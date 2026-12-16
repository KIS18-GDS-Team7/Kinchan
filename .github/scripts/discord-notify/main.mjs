// Discord 通知の entry point。env と event file を読み、GitHub API と Discord の webhook を呼ぶ。
// 通知の中身を決めるロジックは notify.mjs (I/O なし)。
//
// 設計判断:
// - event の内容は $GITHUB_EVENT_PATH の JSON から読む。workflow の run: に ${{ github.event.* }} は展開しない
// - webhook URL と Discord の ID は log に出さない。失敗時に出すのは HTTP status と Discord の error の code・message だけ。
//   fetch の error は message を自前で組む (cause や stack に URL が混ざらないようにする)
// - 再試行は合計 3 回まで。429 は retry_after (無ければ Retry-After header) だけ待ち、5xx と network error は 1s → 2s。
//   待ち時間は 1 回 10 秒を上限にする
// - DISCORD_NOTIFY_DRY_RUN=1 なら送信せず、Discord に送る JSON を stdout に出す (webhook URL は不要)。
//   JSON を jq などに渡せるよう、dry-run の log は stderr に出す

import { readFileSync, realpathSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  buildNotification,
  isForkPullRequestEvent,
  parseMap,
  parseWebhookUrl,
  renderMessage,
} from './notify.mjs';

export const MAX_ATTEMPTS = 3;
export const MAX_WAIT_MS = 10_000;
export const BACKOFF_MS = [1_000, 2_000];
const REQUEST_TIMEOUT_MS = 15_000;
const ERROR_MESSAGE_MAX = 200;

// ---------------------------------------------------------------------------
// log (GitHub Actions の workflow command)
// ---------------------------------------------------------------------------

function escapeCommandData(text) {
  return String(text).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function createLogger(write) {
  return {
    info: (message) => write(String(message)),
    notice: (message) => write(`::notice::${escapeCommandData(message)}`),
    warning: (message) => write(`::warning::${escapeCommandData(message)}`),
    error: (message) => write(`::error::${escapeCommandData(message)}`),
  };
}

// ---------------------------------------------------------------------------
// Discord への POST
// ---------------------------------------------------------------------------

export class PostError extends Error {
  constructor(message, { status = null } = {}) {
    super(message);
    this.name = 'PostError';
    this.status = status;
  }
}

function describeNetworkError(error) {
  // message には URL が混ざりうるので使わず、error の種別と cause の code だけを出す
  const name = error instanceof Error ? error.name : 'Error';
  const code = error?.cause?.code ?? error?.code;
  return typeof code === 'string' ? `${name} (${code})` : name;
}

function clampWait(ms) {
  return Math.min(Math.max(ms, 0), MAX_WAIT_MS);
}

function limit(text) {
  const value = String(text);
  return value.length > ERROR_MESSAGE_MAX ? `${value.slice(0, ERROR_MESSAGE_MAX)}…` : value;
}

// 失敗した response を { retry, waitMs, message } に分類する。body は Discord の error の code と message だけを使う。
async function classifyFailure(response, attempt) {
  let body = null;
  try {
    body = JSON.parse(await response.text());
  } catch {
    // JSON でない body は使わない
  }
  const parts = [`HTTP ${response.status}`];
  if (body && typeof body === 'object') {
    if (body.code !== undefined) parts.push(`code=${limit(body.code)}`);
    if (typeof body.message === 'string') parts.push(`message=${limit(body.message)}`);
  }
  const message = `Discord の webhook が失敗した: ${parts.join(' ')}`;
  const backoff = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length) - 1];

  if (response.status === 429) {
    const fromBody = typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after) ? body.retry_after : null;
    const header = Number(response.headers.get('retry-after'));
    const seconds = fromBody ?? (response.headers.get('retry-after') !== null && Number.isFinite(header) ? header : null);
    return { retry: true, waitMs: clampWait(seconds === null ? backoff : seconds * 1000), message };
  }
  if (response.status >= 500) return { retry: true, waitMs: backoff, message };
  return { retry: false, waitMs: 0, message };
}

/**
 * Discord の webhook に JSON を POST する。成功したら { status, attempts } を返し、失敗したら PostError を投げる。
 * fetchImpl と sleepImpl は test 用に差し替えられる。
 */
export async function postWithRetry({ url, body, fetchImpl = fetch, sleepImpl = sleep, onRetry = () => {} }) {
  const payload = JSON.stringify(body);
  let failure = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let status = null;
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) return { status: response.status, attempts: attempt };
      status = response.status;
      failure = await classifyFailure(response, attempt);
    } catch (error) {
      failure = {
        retry: true,
        waitMs: BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length) - 1],
        message: `Discord の webhook に接続できなかった: ${describeNetworkError(error)}`,
      };
    }
    failure.status = status;
    if (!failure.retry || attempt === MAX_ATTEMPTS) break;
    onRetry({ attempt, waitMs: failure.waitMs, message: failure.message });
    await sleepImpl(failure.waitMs);
  }
  throw new PostError(failure.message, { status: failure.status });
}

// ---------------------------------------------------------------------------
// GitHub API
// ---------------------------------------------------------------------------

/** 返信先の review comment の作者の login を返す。200 以外は reject する。 */
export function createReviewCommentAuthorFetcher({ apiUrl, repoFullName, token, fetchImpl = fetch }) {
  return async (id) => {
    if (!Number.isSafeInteger(Number(id)) || typeof repoFullName !== 'string' || !/^[^/]+\/[^/]+$/.test(repoFullName)) {
      throw new Error('GitHub API の引数が不正');
    }
    const [owner, repo] = repoFullName.split('/');
    const url = `${apiUrl.replace(/\/+$/, '')}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/comments/${Number(id)}`;
    const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
    if (token) headers.authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetchImpl(url, { headers, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      throw new Error(`GitHub API に接続できなかった: ${describeNetworkError(error)}`);
    }
    if (response.status !== 200) throw new Error(`GitHub API が HTTP ${response.status} を返した`);
    const comment = await response.json();
    return typeof comment?.user?.login === 'string' ? comment.user.login : null;
  };
}

// ---------------------------------------------------------------------------
// entry point
// ---------------------------------------------------------------------------

/** 通知を 1 件処理して exit code を返す。 */
export async function run(env = process.env, { fetchImpl = fetch, sleepImpl = sleep } = {}) {
  const dryRun = env.DISCORD_NOTIFY_DRY_RUN === '1';
  const log = createLogger(dryRun ? console.error : console.log);

  try {
    const eventName = env.GITHUB_EVENT_NAME;
    const eventPath = env.GITHUB_EVENT_PATH;
    if (!eventName || !eventPath) {
      log.error('GITHUB_EVENT_NAME と GITHUB_EVENT_PATH が必要');
      return 1;
    }
    const payload = JSON.parse(readFileSync(eventPath, 'utf8'));

    if (isForkPullRequestEvent(eventName, payload)) {
      log.notice(`fork の PR の ${eventName} には secret が渡らないので通知しない`);
      return 0;
    }

    let webhookUrl = null;
    if (!dryRun) {
      if (!env.DISCORD_WEBHOOK_URL) {
        log.notice('DISCORD_WEBHOOK_URL が未設定なので通知しない');
        return 0;
      }
      webhookUrl = parseWebhookUrl(env.DISCORD_WEBHOOK_URL);
      if (webhookUrl === null) {
        log.error('DISCORD_WEBHOOK_URL が Discord の webhook URL の形式 (https://discord.com/api/webhooks/<id>/<token>) でない');
        return 1;
      }
    }

    const map = parseMap(env.DISCORD_NOTIFY_MAP);
    for (const warning of map.warnings) log.warning(warning);

    const notification = await buildNotification({
      eventName,
      payload,
      map,
      getReviewCommentAuthor: createReviewCommentAuthorFetcher({
        apiUrl: env.GITHUB_API_URL || 'https://api.github.com',
        repoFullName: payload.repository?.full_name,
        token: env.GITHUB_TOKEN,
        fetchImpl,
      }),
      // null を返す場合も warning が残るよう、その場で出す
      onWarning: (warning) => log.warning(warning),
    });
    if (notification === null) {
      log.info(`通知対象なし (${eventName}/${payload.action ?? '-'})`);
      return 0;
    }

    const message = renderMessage(notification);
    if (dryRun) {
      console.log(JSON.stringify(message, null, 2));
      return 0;
    }

    await postWithRetry({
      url: webhookUrl,
      body: message,
      fetchImpl,
      sleepImpl,
      onRetry: ({ attempt, waitMs, message: reason }) => log.warning(`${reason}。${waitMs}ms 待って再試行する (${attempt}/${MAX_ATTEMPTS})`),
    });
    log.info(
      `通知した: kind=${notification.kind} #${notification.subject.number} ` +
        `users=${notification.users.length} roles=${notification.teams.length} trusted=${notification.trusted}`,
    );
    return 0;
  } catch (error) {
    log.error(error instanceof PostError ? error.message : `通知に失敗した: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

// node:test が test file として読み込んだり、他の module が import した場合は実行しない
function isEntryPoint() {
  if (!process.argv[1] || process.env.NODE_TEST_CONTEXT) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  process.exitCode = await run(process.env);
}
