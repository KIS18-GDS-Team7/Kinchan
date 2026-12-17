// GitHub の event を Discord への通知に変換する純粋なロジック (I/O なし)。
// entry point は main.mjs。workflow の設計判断は .github/workflows/discord-notify.yml の冒頭を参照。
//
// 設計判断:
// - event の本文・タイトルはすべて untrusted (public repo なので外部の人も issue や comment を作れる)。
//   untrusted な文字列は embed にだけ入れ、markdown を escape する。content には mention と
//   「<操作した人> が #<番号> <操作>」の 1 文しか入れない (login と番号は GitHub が文字種を制限している)
// - 通知先は allowed_mentions で明示する (parse は常に空)。本文中の @everyone や任意の <@id> では通知が飛ばない
// - 権限のない人が起こした event (author_association が OWNER / MEMBER / COLLABORATOR 以外) は投稿するが、
//   allowed_mentions を空にして通知は飛ばさない。assigned など操作に権限が要る event は常に trusted。
//   review_requested は PR の作者が権限なしで起こせるので、作者が起こしたものは PR の author_association で判定する。
//   org の所属を公開していないメンバーは author_association が MEMBER にならないので、
//   対応表の users にある人が作者なら author_association に関わらず trusted とする (ADR-0082)
// - GitHub login と Discord ID の対応表は public な repo に置かず、repository variable から渡す (parseMap)。
//   対応表にない explicit な宛先は ID の代わりに login を文字で出す。本文中の mention は対応表にあるものだけ使う
// - 二重通知を避ける: bot のインラインコメントだけの review は捨て、review comment では PR の作者を宛先から外す
//   (PR の作者には同時に起きる pull_request_review の submitted で通知する)

export const IGNORED_ACTORS = ['github-actions[bot]'];

const TRUSTED_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const ID_PATTERN = /^\d{15,22}$/;
const ZWSP = '​';
const ELLIPSIS = '…';

// Discord の上限 (content 2000、embed title 256、embed description 4096)。
export const EXCERPT_MAX_CODE_POINTS = 300;
export const TITLE_MAX_LENGTH = 256;

// content の文の「#<番号>」に続く部分。通知だけを読んで何が起きたかが分かるように、操作を文で書く
const ACTIONS = {
  review_requested: 'のレビューを依頼しました',
  assigned: 'にアサインしました',
  mentioned: 'でメンションしました',
  commented: 'にコメントしました',
  approved: 'を承認しました',
  changes_requested: 'に修正を依頼しました',
  review_commented: 'をレビューしました',
  review_comment: 'にレビューコメントを付けました',
  merged: 'をマージしました',
  closed: 'をクローズしました',
};

const BLUE = 0x3498db;
const COLORS = {
  approved: 0x2ecc71,
  changes_requested: 0xe74c3c,
  merged: 0x8957e5,
  closed: 0x95a5a6,
};

// ---------------------------------------------------------------------------
// 対応表
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function emptyMap() {
  return { users: new Map(), teams: new Map(), warnings: [] };
}

/**
 * DISCORD_NOTIFY_MAP (JSON 文字列) を解釈する。例外は投げない。
 * 不正な entry は捨て、warning には key だけを書く (値は書かない)。
 * ID は精度が落ちないよう文字列だけを受け付ける。
 */
export function parseMap(jsonText) {
  const result = emptyMap();
  if (typeof jsonText !== 'string' || jsonText.trim() === '') {
    result.warnings.push('DISCORD_NOTIFY_MAP が未設定。mention なしで通知する');
    return result;
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    result.warnings.push('DISCORD_NOTIFY_MAP が JSON として不正。mention なしで通知する');
    return result;
  }
  if (!isPlainObject(parsed)) {
    result.warnings.push('DISCORD_NOTIFY_MAP が object でない。mention なしで通知する');
    return result;
  }
  for (const section of ['users', 'teams']) {
    const entries = parsed[section];
    if (entries === undefined) continue;
    if (!isPlainObject(entries)) {
      result.warnings.push(`DISCORD_NOTIFY_MAP の ${section} が object でない。無視する`);
      continue;
    }
    for (const [key, value] of Object.entries(entries)) {
      if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
        result.warnings.push(`DISCORD_NOTIFY_MAP の ${section}.${key} の ID が不正 (15〜22 桁の数字を文字列で書く)。無視する`);
        continue;
      }
      result[section].set(key.toLowerCase(), value);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// 本文の整形
// ---------------------------------------------------------------------------

function normalizeNewlines(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n');
}

// 閉じていない <!-- は GitHub の描画では末尾まで隠れるので、末尾までを取り除く。
function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
}

// fenced code block (``` と ~~~) を行単位で見分け、行ごとに { line, code } を返す。fence の開始行と終了行も code とする。
// 閉じていない fence は末尾まで code として扱う (CommonMark と同じ)。
function classifyFencedLines(text) {
  const lines = [];
  let fence = null;
  for (const line of text.split('\n')) {
    if (fence) {
      const close = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      lines.push({ line, code: true });
      continue;
    }
    const open = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    // info string に ` を含む ``` 行は fence ではなく inline code
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      fence = { char: open[1][0], length: open[1].length };
      lines.push({ line, code: true });
      continue;
    }
    lines.push({ line, code: false });
  }
  return lines;
}

function stripFencedCode(text) {
  return classifyFencedLines(text)
    .filter(({ code }) => !code)
    .map(({ line }) => line)
    .join('\n');
}

// 同じ長さの ` の連続で囲んだ範囲。空行 (段落の切れ目) はまたがない。
const INLINE_CODE_PATTERN = /(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g;

function stripInlineCode(text) {
  return text.replace(INLINE_CODE_PATTERN, ' ');
}

// inline code を退避する placeholder。Unicode の私用領域の文字で囲み、入力にあるこの文字は先に取り除く
const PLACEHOLDER_OPEN = '\uE000';
const PLACEHOLDER_CLOSE = '\uE001';
const PLACEHOLDER_CHARS = /[\uE000\uE001]/g;
const PLACEHOLDER_PATTERN = /\uE000(\d+)\uE001/g;

// code (fenced code block と inline code) の外側の文字列だけに fn をかける。code の中はそのまま残す。
// inline code は placeholder に置き換えてから段落全体に fn をかけ、後で戻す。
// [`a.ts`](url) のように link の表示文字に inline code があっても、fn は link を一続きの文字列として見る
function mapOutsideCode(text, fn) {
  const mapInline = (segment) => {
    const spans = [];
    const masked = segment
      .replace(PLACEHOLDER_CHARS, '')
      .replace(INLINE_CODE_PATTERN, (span) => `${PLACEHOLDER_OPEN}${spans.push(span) - 1}${PLACEHOLDER_CLOSE}`);
    return fn(masked).replace(PLACEHOLDER_PATTERN, (_, index) => spans[Number(index)]);
  };
  const out = [];
  let prose = [];
  for (const { line, code } of classifyFencedLines(text)) {
    if (!code) {
      prose.push(line);
      continue;
    }
    if (prose.length > 0) out.push(mapInline(prose.join('\n')));
    prose = [];
    out.push(line);
  }
  if (prose.length > 0) out.push(mapInline(prose.join('\n')));
  return out.join('\n');
}

// 段落を区切る HTML の要素。tag を改行に置き換える
const BLOCK_TAGS = new Set([
  'blockquote', 'br', 'details', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr',
  'li', 'ol', 'p', 'pre', 'summary', 'table', 'tbody', 'thead', 'tr', 'ul',
]);

// HTML の tag を取り除く (tag の間の文字は残す)。段落を区切る要素の tag は改行にする。
// <@id>、<#id>、<https://…>、<foo@example.com> は tag の形ではないので残る (escape で無害化する)
function stripHtmlTags(text) {
  return text.replace(/<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?\/?>/g, (_, name) =>
    BLOCK_TAGS.has(name.toLowerCase()) ? '\n' : '',
  );
}

// 画像 ![alt](url) は取り除き、link [text](url) は text だけにする。url の中の ( ) は 1 段までの入れ子を扱う
const LINK_DESTINATION = String.raw`\((?:[^()\s]|\([^()\s]*\))*(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?\)`;
const IMAGE_PATTERN = new RegExp(String.raw`!\[[^\[\]\n]*\]` + LINK_DESTINATION, 'g');
const LINK_PATTERN = new RegExp(String.raw`\[([^\[\]\n]*)\]` + LINK_DESTINATION, 'g');

function flattenLinks(text) {
  return text.replace(IMAGE_PATTERN, '').replace(LINK_PATTERN, '$1');
}

function stripQuoteLines(text) {
  return text
    .split('\n')
    .filter((line) => !/^[ \t]*>/.test(line))
    .join('\n');
}

// 直前が英数字・_ / . @ - のときは mention としない (email や URL を除く)。
// login は英数字と - (先頭は英数字、最大 39 文字)。@org/slug の slug は英数字 . _ -。
const MENTION_PATTERN = /(?<![A-Za-z0-9_/.@-])@([A-Za-z0-9][A-Za-z0-9-]{0,38})(?![A-Za-z0-9-])(?:\/([A-Za-z0-9._-]+))?/g;

/**
 * 本文から @login と @org/team を抜き出す。対応表との突き合わせは呼び出し側で行う。
 * code block、inline code、HTML comment、引用行の中は無視する。
 * @org/team は org が一致するときだけ team の mention とし、一致しなければ user の mention としても扱わない。
 */
export function extractMentions(text, { org } = {}) {
  const result = { users: [], teams: [] };
  if (text === null || text === undefined) return result;
  let body = normalizeNewlines(text);
  body = stripFencedCode(body);
  body = stripInlineCode(body);
  body = stripHtmlComments(body);
  body = stripQuoteLines(body);

  const users = new Set();
  const teams = new Set();
  const orgLower = typeof org === 'string' ? org.toLowerCase() : null;
  for (const match of body.matchAll(MENTION_PATTERN)) {
    const [, head, slugRaw] = match;
    if (slugRaw === undefined) {
      users.add(head.replace(/-+$/, '').toLowerCase());
      continue;
    }
    const slug = slugRaw.replace(/\.+$/, '');
    if (slug !== '' && orgLower !== null && head.toLowerCase() === orgLower) {
      teams.add(slug.toLowerCase());
    }
  }
  result.users = [...users];
  result.teams = [...teams];
  return result;
}

/**
 * 抜粋を作る。escape の前に呼ぶ。
 * HTML comment を除き、code の外側では HTML の tag と画像を除いて link を文字だけにする。
 * 行末と前後の空白を除き、3 行以上の連続改行を 2 行にし、code point 単位で切る。
 */
export function formatExcerpt(text, limit = EXCERPT_MAX_CODE_POINTS) {
  let body = stripHtmlComments(normalizeNewlines(text));
  body = mapOutsideCode(body, (segment) => flattenLinks(stripHtmlTags(segment)).replace(/[ \t]+(?=\n)/g, ''));
  body = body.trim();
  body = body.replace(/\n(?:[ \t]*\n){2,}/g, '\n\n');
  const codePoints = Array.from(body);
  if (codePoints.length <= limit) return body;
  return codePoints.slice(0, limit).join('') + ELLIPSIS;
}

/**
 * Discord の markdown と mention に効く文字を無害化する。
 * - \ * _ ~ ` | [ ] < は常に backslash で escape する。[ ] < を escape するので [x](url) の masked link や <@id> は成立しない
 * - 行頭の > と # (と -# の #) は引用・見出し・subtext になるので escape する (行の途中では何も起きない)
 * - @ は backslash ではなく直後に zero-width space を入れる (@everyone と @here を無効にする)
 * - ( ) は [ ] を escape していれば害がないので escape しない
 */
export function escapeMarkdown(text) {
  return String(text ?? '')
    .replace(/[\\*_~`|[\]<]/g, '\\$&')
    .replace(/(^|\n)([ \t]*(?:-(?=#))?)([>#])/g, '$1$2\\$3')
    .replace(/@/g, `@${ZWSP}`);
}

// raw を escape したうえで maxLength (UTF-16 の長さ) に収める。収まらなければ raw の末尾から削って … を付ける。
function escapeAndFit(raw, maxLength) {
  const full = escapeMarkdown(raw);
  if (full.length <= maxLength) return full;
  const codePoints = Array.from(raw).slice(0, maxLength);
  for (let n = codePoints.length - 1; n > 0; n--) {
    const candidate = escapeMarkdown(codePoints.slice(0, n).join('')) + ELLIPSIS;
    if (candidate.length <= maxLength) return candidate;
  }
  return ELLIPSIS;
}

// ---------------------------------------------------------------------------
// event の解釈
// ---------------------------------------------------------------------------

function subjectOf(item, url, isPullRequest) {
  return {
    number: item?.number,
    title: typeof item?.title === 'string' ? item.title : '',
    url: url ?? item?.html_url,
    isPullRequest,
  };
}

function nonEmptyStrings(...logins) {
  return logins.filter((login) => typeof login === 'string' && login !== '');
}

function sameLogin(a, b) {
  return typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
}

/**
 * event ごとの規則 (kind、explicit な宛先、mention を読む本文、link 先、抜粋、信頼の判定の根拠)。
 * 通知しない event は null。
 *   principal: author_association を見る主体 object。null なら常に trusted
 *   replyToId: review comment の返信先。作者は呼び出し側が非同期に引く
 *   excludePrAuthor: PR の作者を宛先から外す
 */
function describeEvent(eventName, payload) {
  const { pull_request: pr, issue, comment, review } = payload;
  const base = {
    explicitUsers: [],
    explicitTeams: [],
    mentionText: null,
    excerpt: '',
    principal: null,
    replyToId: null,
    excludePrAuthor: false,
  };

  switch (`${eventName}/${payload.action}`) {
    case 'pull_request/review_requested':
      if (!pr) return null;
      return {
        ...base,
        kind: 'review_requested',
        subject: subjectOf(pr, undefined, true),
        explicitUsers: nonEmptyStrings(payload.requested_reviewer?.login),
        explicitTeams: nonEmptyStrings(payload.requested_team?.slug),
        // PR の作者は権限が無くても review request を起こせる (CODEOWNERS による自動の依頼、再依頼)。
        // 作者が起こした依頼は PR の author_association で判定し、作者以外が起こした依頼は常に trusted
        principal: sameLogin(payload.sender?.login, pr.user?.login) ? pr : null,
      };
    case 'pull_request/assigned':
      if (!pr) return null;
      return {
        ...base,
        kind: 'assigned',
        subject: subjectOf(pr, undefined, true),
        explicitUsers: nonEmptyStrings(payload.assignee?.login),
      };
    case 'pull_request/opened':
      if (!pr || pr.draft === true) return null;
    // fallthrough
    case 'pull_request/ready_for_review':
      if (!pr) return null;
      return {
        ...base,
        kind: 'mentioned',
        subject: subjectOf(pr, undefined, true),
        mentionText: pr.body,
        excerpt: pr.body ?? '',
        principal: pr,
      };
    case 'pull_request/closed':
      if (!pr) return null;
      return {
        ...base,
        kind: pr.merged ? 'merged' : 'closed',
        subject: subjectOf(pr, undefined, true),
        explicitUsers: nonEmptyStrings(pr.user?.login),
      };
    case 'issues/opened':
      if (!issue) return null;
      return {
        ...base,
        kind: 'mentioned',
        subject: subjectOf(issue, undefined, false),
        mentionText: issue.body,
        excerpt: issue.body ?? '',
        principal: issue,
      };
    case 'issues/assigned':
      if (!issue) return null;
      return {
        ...base,
        kind: 'assigned',
        subject: subjectOf(issue, undefined, false),
        explicitUsers: nonEmptyStrings(payload.assignee?.login),
      };
    case 'issue_comment/created':
      if (!issue || !comment) return null;
      return {
        ...base,
        kind: 'commented',
        subject: subjectOf(issue, comment.html_url, Boolean(issue.pull_request)),
        explicitUsers: nonEmptyStrings(issue.user?.login),
        mentionText: comment.body,
        excerpt: comment.body ?? '',
        principal: comment,
      };
    case 'pull_request_review/submitted': {
      if (!pr || !review) return null;
      const state = String(review.state ?? '').toLowerCase();
      const kind = { approved: 'approved', changes_requested: 'changes_requested', commented: 'review_commented' }[state];
      if (!kind) return null;
      const body = typeof review.body === 'string' ? review.body : '';
      // bot のインラインコメントは 1 件ごとに review になる。総評の comment が作られたときに通知するので捨てる
      if (kind === 'review_commented' && body.trim() === '' && payload.sender?.type === 'Bot') return null;
      return {
        ...base,
        kind,
        subject: subjectOf(pr, review.html_url, true),
        explicitUsers: nonEmptyStrings(pr.user?.login),
        mentionText: review.body,
        // 本文なしの commented は review comment だけの review。承認と修正依頼は label で足りるので抜粋を出さない
        excerpt: body.trim() === '' && kind === 'review_commented' ? '(インラインコメント)' : body,
        principal: review,
      };
    }
    case 'pull_request_review_comment/created':
      if (!pr || !comment) return null;
      return {
        ...base,
        kind: 'review_comment',
        subject: subjectOf(pr, comment.html_url, true),
        mentionText: comment.body,
        excerpt: comment.body ?? '',
        principal: comment,
        replyToId: comment.in_reply_to_id ?? null,
        excludePrAuthor: true,
      };
    default:
      return null;
  }
}

// principal の作者 (本文を書いた人) で判定する。ready_for_review などは sender と作者が違うことがある
function isTrusted(spec, payload, map) {
  if (spec.principal === null) return true;
  if (payload.sender?.type === 'Bot') return true;
  if (TRUSTED_ASSOCIATIONS.has(spec.principal?.author_association)) return true;
  const author = spec.principal?.user?.login;
  return typeof author === 'string' && map.users.has(author.toLowerCase());
}

const PULL_REQUEST_EVENTS = new Set(['pull_request', 'pull_request_review', 'pull_request_review_comment']);

/**
 * PR 系の event (pull_request、pull_request_review、pull_request_review_comment) は fork の PR だと secret が渡らない。
 * 通知を諦める event かどうかを判定する。head の repo が消えている (fork の削除) 場合も fork として扱う。
 */
export function isForkPullRequestEvent(eventName, payload) {
  if (!PULL_REQUEST_EVENTS.has(eventName)) return false;
  const head = payload?.pull_request?.head?.repo?.full_name;
  const base = payload?.repository?.full_name;
  return typeof head !== 'string' || typeof base !== 'string' || head.toLowerCase() !== base.toLowerCase();
}

/**
 * event を通知 object に変換する。通知しない event は null。
 * getReviewCommentAuthor(id) は review comment の作者の login か null を返す async 関数 (reject してもよい)。
 * warning は notification.warnings に積み、onWarning があればその場でも渡す
 * (返信先の取得に失敗して宛先が 0 件になり null を返すときも、warning が残るようにするため)。
 */
export async function buildNotification({ eventName, payload, map = emptyMap(), getReviewCommentAuthor, onWarning }) {
  const actorLogin = payload?.sender?.login;
  if (typeof actorLogin !== 'string' || actorLogin === '') return null;
  if (IGNORED_ACTORS.includes(actorLogin)) return null;

  const spec = describeEvent(eventName, payload);
  if (spec === null) return null;

  const warnings = [];
  const org = payload.repository?.owner?.login;

  const users = new Map(); // 小文字の login -> { login, id }
  const teams = new Map(); // 小文字の slug -> { slug, org, id }
  const addUser = (login, id) => {
    const key = login.toLowerCase();
    if (!users.has(key)) users.set(key, { login, id });
  };
  const addTeam = (slug, id) => {
    const key = slug.toLowerCase();
    if (!teams.has(key)) teams.set(key, { slug, org, id });
  };

  // explicit な宛先: 対応表になくても残す (id は null)
  for (const login of spec.explicitUsers) addUser(login, map.users.get(login.toLowerCase()) ?? null);
  for (const slug of spec.explicitTeams) addTeam(slug, map.teams.get(slug.toLowerCase()) ?? null);

  if (spec.replyToId !== null && typeof getReviewCommentAuthor === 'function') {
    try {
      const login = await getReviewCommentAuthor(spec.replyToId);
      if (typeof login === 'string' && login !== '') addUser(login, map.users.get(login.toLowerCase()) ?? null);
    } catch (error) {
      const warning = `返信先の review comment の作者を取得できなかった: ${error instanceof Error ? error.message : String(error)}`;
      warnings.push(warning);
      if (typeof onWarning === 'function') onWarning(warning);
    }
  }

  // mention の宛先: 対応表にあるものだけ
  const mentions = extractMentions(spec.mentionText, { org });
  for (const login of mentions.users) {
    const id = map.users.get(login);
    if (id) addUser(login, id);
  }
  for (const slug of mentions.teams) {
    const id = map.teams.get(slug);
    if (id) addTeam(slug, id);
  }

  // 自分自身への通知を出さない。review comment では PR の作者も外す
  users.delete(actorLogin.toLowerCase());
  if (spec.excludePrAuthor && typeof payload.pull_request?.user?.login === 'string') {
    users.delete(payload.pull_request.user.login.toLowerCase());
  }
  if (users.size === 0 && teams.size === 0) return null;

  return {
    kind: spec.kind,
    trusted: isTrusted(spec, payload, map),
    users: [...users.values()],
    teams: [...teams.values()],
    actor: {
      login: actorLogin,
      avatarUrl: payload.sender.avatar_url,
      url: payload.sender.html_url,
    },
    subject: spec.subject,
    excerpt: spec.excerpt,
    repo: payload.repository?.full_name ?? '',
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Discord の payload
// ---------------------------------------------------------------------------

function unique(values) {
  return [...new Set(values)];
}

function codeSpan(text) {
  return `\`${String(text).replaceAll('`', '')}\``;
}

/** 通知 object から Discord の webhook に送る JSON を作る。 */
export function renderMessage(notification) {
  const { kind, trusted, users, teams, actor, subject, excerpt, repo } = notification;

  const mentionParts = [];
  const userIds = [];
  const roleIds = [];
  for (const user of users) {
    if (user.id) {
      mentionParts.push(`<@${user.id}>`);
      userIds.push(user.id);
    } else {
      mentionParts.push(codeSpan(`@${user.login}`));
    }
  }
  for (const team of teams) {
    if (team.id) {
      mentionParts.push(`<@&${team.id}>`);
      roleIds.push(team.id);
    } else {
      mentionParts.push(codeSpan(team.org ? `@${team.org}/${team.slug}` : `@${team.slug}`));
    }
  }
  // actor の login は bot だと claude[bot] のように [ ] を含むので escape する
  const sentence = `${escapeMarkdown(actor.login)} が #${subject.number} ${ACTIONS[kind] ?? kind}`;
  const content = [...unique(mentionParts), sentence].join(' ');

  const prefix = `#${subject.number} `;
  const embed = {
    author: {
      name: actor.login,
      ...(actor.url ? { url: actor.url } : {}),
      ...(actor.avatarUrl ? { icon_url: actor.avatarUrl } : {}),
    },
    title: prefix + escapeAndFit(String(subject.title ?? '').replace(/\s*[\r\n]+\s*/g, ' '), TITLE_MAX_LENGTH - prefix.length),
    ...(subject.url ? { url: subject.url } : {}),
  };
  // 300 code point + … を escape しても最大で 2 倍 (601) なので、description の上限 4096 を超えない
  const description = escapeMarkdown(formatExcerpt(excerpt));
  if (description !== '') embed.description = description;
  embed.color = COLORS[kind] ?? BLUE;
  embed.footer = { text: repo };

  return {
    content,
    embeds: [embed],
    allowed_mentions: {
      parse: [],
      users: trusted ? unique(userIds) : [],
      roles: trusted ? unique(roleIds) : [],
    },
  };
}

// ---------------------------------------------------------------------------
// webhook URL
// ---------------------------------------------------------------------------

/**
 * webhook URL を検証し、wait=true を足した URL を返す。不正なら null。
 * 既存の query (thread_id など) は残す。
 */
export function parseWebhookUrl(raw) {
  let url;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.hostname !== 'discord.com' && url.hostname !== 'discordapp.com') return null;
  if (url.port !== '' || url.username !== '' || url.password !== '') return null;
  if (!/^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(url.pathname)) return null;
  url.hash = '';
  url.searchParams.set('wait', 'true');
  return url;
}
