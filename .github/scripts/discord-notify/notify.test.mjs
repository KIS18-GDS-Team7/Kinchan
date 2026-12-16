// notify.mjs (通知の中身) と main.mjs (webhook への POST、entry point) の test。
// 実行: node --test .github/scripts/discord-notify/
// payload は test 内に最小限で書く。Discord と GitHub には送信しない (fetch は差し替える)。

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { BACKOFF_MS, MAX_WAIT_MS, PostError, createReviewCommentAuthorFetcher, postWithRetry, run } from './main.mjs';
import {
  IGNORED_ACTORS,
  buildNotification,
  escapeMarkdown,
  extractMentions,
  formatExcerpt,
  isForkPullRequestEvent,
  parseMap,
  parseWebhookUrl,
  renderMessage,
} from './notify.mjs';

// ---------------------------------------------------------------------------
// 共通の部品
// ---------------------------------------------------------------------------

const ORG = 'KIS18-GDS-Team7';
const REPO = `${ORG}/Kinchan`;
const ID = {
  kinoko: '111111111111111111',
  alice: '222222222222222222',
  bob: '333333333333333333',
  platform: '444444444444444444',
};
const MAP = parseMap(
  JSON.stringify({
    users: { UnrealKinoko: ID.kinoko, alice: ID.alice, Bob: ID.bob },
    teams: { Platform: ID.platform },
  }),
);

const repository = { full_name: REPO, owner: { login: ORG } };
const person = (login, extra = {}) => ({
  login,
  type: 'User',
  avatar_url: `https://avatars.example/${login}.png`,
  html_url: `https://github.com/${login}`,
  ...extra,
});
const pullRequest = (extra = {}) => ({
  number: 7,
  title: 'PR title',
  html_url: `https://github.com/${REPO}/pull/7`,
  user: person('author'),
  body: null,
  draft: false,
  merged: false,
  author_association: 'MEMBER',
  head: { repo: { full_name: REPO } },
  ...extra,
});
const issue = (extra = {}) => ({
  number: 5,
  title: 'Issue title',
  html_url: `https://github.com/${REPO}/issues/5`,
  user: person('author'),
  body: null,
  author_association: 'MEMBER',
  ...extra,
});

const notify = (eventName, payload, options = {}) =>
  buildNotification({ eventName, payload: { repository, ...payload }, map: MAP, ...options });
const logins = (notification) => notification.users.map((u) => u.login);

// ---------------------------------------------------------------------------
// parseMap
// ---------------------------------------------------------------------------

describe('parseMap', () => {
  it('key を小文字にして users と teams を読む', () => {
    assert.deepEqual([...MAP.users], [
      ['unrealkinoko', ID.kinoko],
      ['alice', ID.alice],
      ['bob', ID.bob],
    ]);
    assert.deepEqual([...MAP.teams], [['platform', ID.platform]]);
    assert.deepEqual(MAP.warnings, []);
  });

  for (const [name, input] of [
    ['未設定', undefined],
    ['null', null],
    ['空文字', ''],
    ['空白だけ', '  \n'],
    ['JSON として不正', '{users:'],
    ['array', '[]'],
    ['null の JSON', 'null'],
    ['数値の JSON', '42'],
    ['文字列の JSON', '"x"'],
  ]) {
    it(`${name} は空の map と warning を返し、例外を投げない`, () => {
      const result = parseMap(input);
      assert.equal(result.users.size, 0);
      assert.equal(result.teams.size, 0);
      assert.equal(result.warnings.length, 1);
    });
  }

  it('不正な ID の entry を捨て、warning には key だけを書く', () => {
    const result = parseMap(
      JSON.stringify({
        users: {
          ok: '123456789012345',
          short: '12345678901234',
          long: '1234567890123456789012 3',
          letters: '12345678901234a',
          number: 123456789012345678,
          nul: null,
        },
        teams: { bad: 'role-id' },
      }),
    );
    assert.deepEqual([...result.users.keys()], ['ok']);
    assert.equal(result.teams.size, 0);
    assert.equal(result.warnings.length, 6);
    const text = result.warnings.join('\n');
    for (const key of ['short', 'long', 'letters', 'number', 'nul', 'bad']) assert.ok(text.includes(key), key);
    for (const value of ['12345678901234a', 'role-id', '123456789012345678', '12345678901234']) {
      assert.ok(!text.includes(value), `値 ${value} を warning に出さない`);
    }
  });

  it('users や teams が object でなければその section だけ捨てる', () => {
    const result = parseMap(JSON.stringify({ users: ['x'], teams: { a: ID.platform } }));
    assert.equal(result.users.size, 0);
    assert.deepEqual([...result.teams.keys()], ['a']);
    assert.equal(result.warnings.length, 1);
  });
});

// ---------------------------------------------------------------------------
// extractMentions
// ---------------------------------------------------------------------------

describe('extractMentions', () => {
  const extract = (text) => extractMentions(text, { org: ORG });

  it('user と team を小文字・重複なしで返す', () => {
    assert.deepEqual(extract('@UnrealKinoko と @unrealkinoko と @alice、@KIS18-GDS-Team7/Platform'), {
      users: ['unrealkinoko', 'alice'],
      teams: ['platform'],
    });
  });

  it('文末の句読点や日本語が直後に続く形を扱う', () => {
    assert.deepEqual(extract('@UnrealKinoko、確認お願いします').users, ['unrealkinoko']);
    assert.deepEqual(extract('@UnrealKinokoさん、お願いします').users, ['unrealkinoko']);
    assert.deepEqual(extract('お願い@alice。').users, ['alice']);
    assert.deepEqual(extract('(@alice) と @bob.').users, ['alice', 'bob']);
    assert.deepEqual(extract('@alice: ok\n@bob?').users, ['alice', 'bob']);
    assert.deepEqual(extract('cc @KIS18-GDS-Team7/platform.').teams, ['platform']);
  });

  it('login の文字種と長さ', () => {
    assert.deepEqual(extract('@a-b-c @a1').users, ['a-b-c', 'a1']);
    assert.deepEqual(extract(`@${'a'.repeat(39)}`).users, ['a'.repeat(39)]);
    assert.deepEqual(extract(`@${'a'.repeat(40)}`).users, []);
    assert.deepEqual(extract('@-alice @_alice').users, []);
  });

  it('code block (``` と ~~~) の中は無視する', () => {
    const text = ['@alice', '```', '@bob', '```', '~~~sh', '@UnrealKinoko', '~~~', '@after'].join('\n');
    assert.deepEqual(extract(text).users, ['alice', 'after']);
  });

  it('fence は同じ文字で閉じる。閉じていなければ末尾まで code', () => {
    assert.deepEqual(extract('```\n@bob\n~~~\n@alice\n```\n@after').users, ['after']);
    assert.deepEqual(extract('@before\n```\n@bob\n@alice').users, ['before']);
    assert.deepEqual(extract('````\n```\n@bob\n```\n````\n@after').users, ['after']);
  });

  it('inline code の中は無視する', () => {
    assert.deepEqual(extract('`@bob` と @alice と ``@UnrealKinoko ` @x``').users, ['alice']);
  });

  it('HTML comment の中は無視する (複数行、閉じていないものも)', () => {
    assert.deepEqual(extract('<!-- @bob -->@alice<!--\n@UnrealKinoko\n-->').users, ['alice']);
    assert.deepEqual(extract('@alice\n<!-- @bob').users, ['alice']);
  });

  it('行頭が > の引用行は無視する', () => {
    assert.deepEqual(extract('> @bob said\n>@UnrealKinoko\n@alice').users, ['alice']);
  });

  it('email や URL は mention としない', () => {
    assert.deepEqual(extract('mail me at foo@example.com, https://github.com/@bob ,a/@alice, x@@y, foo.@bar').users, []);
  });

  it('@org/team は org が一致するときだけ team とし、user の mention としては扱わない', () => {
    assert.deepEqual(extract('@other-org/platform'), { users: [], teams: [] });
    assert.deepEqual(extract('@kis18-gds-team7/Platform'), { users: [], teams: ['platform'] });
    assert.deepEqual(extractMentions('@KIS18-GDS-Team7/platform', {}), { users: [], teams: [] });
  });

  it('null / undefined / 空は空の結果', () => {
    for (const text of [null, undefined, '']) assert.deepEqual(extract(text), { users: [], teams: [] });
  });

  it('CRLF の本文でも行ごとの規則が効く', () => {
    assert.deepEqual(extract('> @bob\r\n```\r\n@alice\r\n```\r\n@UnrealKinoko').users, ['unrealkinoko']);
  });
});

// ---------------------------------------------------------------------------
// buildNotification: event ごとの規則
// ---------------------------------------------------------------------------

describe('buildNotification: 表の各行', () => {
  it('pull_request / review_requested (user)', async () => {
    const n = await notify('pull_request', {
      action: 'review_requested',
      sender: person('author'),
      pull_request: pullRequest(),
      requested_reviewer: person('alice'),
    });
    assert.equal(n.kind, 'review_requested');
    assert.equal(n.trusted, true);
    assert.deepEqual(n.users, [{ login: 'alice', id: ID.alice }]);
    assert.deepEqual(n.teams, []);
    assert.equal(n.subject.url, `https://github.com/${REPO}/pull/7`);
    assert.equal(n.subject.number, 7);
    assert.equal(n.subject.isPullRequest, true);
    assert.equal(n.excerpt, '');
    assert.equal(n.repo, REPO);
    assert.deepEqual(n.actor, { login: 'author', avatarUrl: 'https://avatars.example/author.png', url: 'https://github.com/author' });
  });

  it('pull_request / review_requested (team)', async () => {
    const n = await notify('pull_request', {
      action: 'review_requested',
      sender: person('author'),
      pull_request: pullRequest(),
      requested_team: { slug: 'platform' },
    });
    assert.deepEqual(n.users, []);
    assert.deepEqual(n.teams, [{ slug: 'platform', org: ORG, id: ID.platform }]);
  });

  it('pull_request / assigned', async () => {
    const n = await notify('pull_request', {
      action: 'assigned',
      sender: person('author'),
      pull_request: pullRequest(),
      assignee: person('bob'),
    });
    assert.equal(n.kind, 'assigned');
    assert.deepEqual(logins(n), ['bob']);
    assert.equal(n.subject.url, `https://github.com/${REPO}/pull/7`);
    assert.equal(n.excerpt, '');
  });

  for (const action of ['opened', 'ready_for_review']) {
    it(`pull_request / ${action}: PR body の mention を通知し、抜粋は PR body`, async () => {
      const n = await notify('pull_request', {
        action,
        sender: person('author'),
        pull_request: pullRequest({ body: 'レビューお願いします @alice @claude' }),
      });
      assert.equal(n.kind, 'mentioned');
      assert.deepEqual(n.users, [{ login: 'alice', id: ID.alice }]);
      assert.equal(n.excerpt, 'レビューお願いします @alice @claude');
      assert.equal(n.subject.url, `https://github.com/${REPO}/pull/7`);
      assert.equal(n.trusted, true);
    });
  }

  it('pull_request / opened: draft は null、ready_for_review では draft でも通知する', async () => {
    const base = { sender: person('author'), pull_request: pullRequest({ draft: true, body: '@alice' }) };
    assert.equal(await notify('pull_request', { action: 'opened', ...base }), null);
    assert.notEqual(await notify('pull_request', { action: 'ready_for_review', ...base }), null);
  });

  it('pull_request / closed: merged か closed かで kind が変わり、PR の作者に通知する', async () => {
    const closer = person('alice');
    const merged = await notify('pull_request', {
      action: 'closed',
      sender: closer,
      pull_request: pullRequest({ merged: true, user: person('bob') }),
    });
    assert.equal(merged.kind, 'merged');
    assert.deepEqual(logins(merged), ['bob']);
    assert.equal(merged.trusted, true);
    assert.equal(merged.excerpt, '');

    const closed = await notify('pull_request', {
      action: 'closed',
      sender: closer,
      pull_request: pullRequest({ merged: false, user: person('bob') }),
    });
    assert.equal(closed.kind, 'closed');
    assert.deepEqual(logins(closed), ['bob']);
  });

  it('issues / opened', async () => {
    const n = await notify('issues', {
      action: 'opened',
      sender: person('author'),
      issue: issue({ body: '@bob 見てください' }),
    });
    assert.equal(n.kind, 'mentioned');
    assert.deepEqual(logins(n), ['bob']);
    assert.equal(n.subject.url, `https://github.com/${REPO}/issues/5`);
    assert.equal(n.subject.isPullRequest, false);
    assert.equal(n.excerpt, '@bob 見てください');
  });

  it('issues / assigned', async () => {
    const n = await notify('issues', {
      action: 'assigned',
      sender: person('author'),
      issue: issue(),
      assignee: person('alice'),
    });
    assert.equal(n.kind, 'assigned');
    assert.deepEqual(logins(n), ['alice']);
    assert.equal(n.subject.url, `https://github.com/${REPO}/issues/5`);
  });

  it('issue_comment / created: issue の作者と mention に通知し、link は comment', async () => {
    const n = await notify('issue_comment', {
      action: 'created',
      sender: person('bob'),
      issue: issue({ user: person('alice') }),
      comment: { html_url: `https://github.com/${REPO}/issues/5#issuecomment-1`, body: 'cc @UnrealKinoko', author_association: 'MEMBER' },
    });
    assert.equal(n.kind, 'commented');
    assert.deepEqual(logins(n), ['alice', 'unrealkinoko']);
    assert.equal(n.subject.url, `https://github.com/${REPO}/issues/5#issuecomment-1`);
    assert.equal(n.subject.isPullRequest, false);
    assert.equal(n.excerpt, 'cc @UnrealKinoko');
  });

  it('issue_comment / created: PR への comment は isPullRequest', async () => {
    const n = await notify('issue_comment', {
      action: 'created',
      sender: person('bob'),
      issue: issue({ user: person('alice'), pull_request: { url: 'x' } }),
      comment: { html_url: 'https://github.com/c', body: 'x', author_association: 'MEMBER' },
    });
    assert.equal(n.subject.isPullRequest, true);
  });

  const reviewPayload = (state, extra = {}) => ({
    action: 'submitted',
    sender: person('alice'),
    pull_request: pullRequest({ user: person('bob') }),
    review: {
      state,
      body: 'LGTM @UnrealKinoko',
      html_url: `https://github.com/${REPO}/pull/7#pullrequestreview-1`,
      author_association: 'MEMBER',
    },
    ...extra,
  });

  for (const [state, kind] of [
    ['approved', 'approved'],
    ['changes_requested', 'changes_requested'],
    ['commented', 'review_commented'],
    ['APPROVED', 'approved'],
  ]) {
    it(`pull_request_review / submitted (${state}) は ${kind}`, async () => {
      const n = await notify('pull_request_review', reviewPayload(state));
      assert.equal(n.kind, kind);
      assert.deepEqual(logins(n), ['bob', 'unrealkinoko']);
      assert.equal(n.subject.url, `https://github.com/${REPO}/pull/7#pullrequestreview-1`);
      assert.equal(n.subject.isPullRequest, true);
      assert.equal(n.excerpt, 'LGTM @UnrealKinoko');
    });
  }

  it('pull_request_review / submitted: dismissed などは null', async () => {
    assert.equal(await notify('pull_request_review', reviewPayload('dismissed')), null);
    assert.equal(await notify('pull_request_review', reviewPayload('pending')), null);
  });

  it('pull_request_review / submitted: commented で body が空なら抜粋は (インラインコメント)', async () => {
    const payload = reviewPayload('commented');
    payload.review.body = null;
    const n = await notify('pull_request_review', payload);
    assert.equal(n.excerpt, '(インラインコメント)');
    assert.deepEqual(logins(n), ['bob']);
  });

  for (const state of ['approved', 'changes_requested']) {
    it(`pull_request_review / submitted: ${state} で body が空なら抜粋は出さない`, async () => {
      const payload = reviewPayload(state);
      payload.review.body = '  ';
      const n = await notify('pull_request_review', payload);
      assert.equal(n.excerpt.trim(), '');
      assert.equal('description' in renderMessage(n).embeds[0], false);
    });
  }

  it('pull_request_review_comment / created: 返信先の作者と mention に通知し、link は comment', async () => {
    const asked = [];
    const n = await notify('pull_request_review_comment', {
      action: 'created',
      sender: person('alice'),
      pull_request: pullRequest({ user: person('author') }),
      comment: {
        html_url: `https://github.com/${REPO}/pull/7#discussion_r1`,
        body: '直しました @UnrealKinoko',
        in_reply_to_id: 99,
        author_association: 'MEMBER',
      },
    }, {
      getReviewCommentAuthor: async (id) => {
        asked.push(id);
        return 'Bob';
      },
    });
    assert.deepEqual(asked, [99]);
    assert.equal(n.kind, 'review_comment');
    assert.deepEqual(n.users, [
      { login: 'Bob', id: ID.bob },
      { login: 'unrealkinoko', id: ID.kinoko },
    ]);
    assert.equal(n.subject.url, `https://github.com/${REPO}/pull/7#discussion_r1`);
    assert.equal(n.excerpt, '直しました @UnrealKinoko');
  });

  it('表に無い event / action は null', async () => {
    const sender = person('author');
    const cases = [
      ['pull_request', { action: 'synchronize', pull_request: pullRequest() }],
      ['pull_request', { action: 'labeled', pull_request: pullRequest() }],
      ['pull_request', { action: 'unassigned', pull_request: pullRequest(), assignee: person('bob') }],
      ['issues', { action: 'closed', issue: issue() }],
      ['issues', { action: 'labeled', issue: issue() }],
      ['issue_comment', { action: 'edited', issue: issue(), comment: { body: '@bob' } }],
      ['pull_request_review', { action: 'dismissed', pull_request: pullRequest(), review: { state: 'approved' } }],
      ['pull_request_review_comment', { action: 'edited', pull_request: pullRequest(), comment: { body: '@bob' } }],
      ['pull_request_target', { action: 'opened', pull_request: pullRequest({ body: '@bob' }) }],
      ['push', {}],
    ];
    for (const [eventName, payload] of cases) {
      assert.equal(await notify(eventName, { sender, ...payload }), null, `${eventName}/${payload.action}`);
    }
  });
});

describe('buildNotification: 宛先', () => {
  it('自分自身には通知しない (大文字小文字を無視)', async () => {
    const n = await notify('pull_request', {
      action: 'assigned',
      sender: person('Alice'),
      pull_request: pullRequest({ body: '' }),
      assignee: person('alice'),
    });
    assert.equal(n, null);

    const comment = await notify('issue_comment', {
      action: 'created',
      sender: person('ALICE'),
      issue: issue({ user: person('alice') }),
      comment: { html_url: 'https://github.com/c', body: '@alice @bob', author_association: 'MEMBER' },
    });
    assert.deepEqual(logins(comment), ['bob']);
  });

  it('宛先が 0 件なら null (対応表にない mention だけの場合を含む)', async () => {
    const n = await notify('issues', {
      action: 'opened',
      sender: person('author'),
      issue: issue({ body: '@claude お願いします。@nobody' }),
    });
    assert.equal(n, null);
    assert.equal(
      await notify('issues', { action: 'opened', sender: person('author'), issue: issue({ body: null }) }),
      null,
    );
  });

  it('IGNORED_ACTORS の操作は通知しない', async () => {
    assert.deepEqual(IGNORED_ACTORS, ['github-actions[bot]']);
    const n = await notify('pull_request', {
      action: 'assigned',
      sender: person('github-actions[bot]', { type: 'Bot' }),
      pull_request: pullRequest(),
      assignee: person('alice'),
    });
    assert.equal(n, null);
  });

  it('sender が無い payload は null', async () => {
    assert.equal(await notify('issues', { action: 'opened', issue: issue({ body: '@alice' }) }), null);
  });

  it('本文の mention は対応表にあるものだけ採用し、code や引用の中は無視する', async () => {
    const body = ['@alice', '`@bob`', '```', '@UnrealKinoko', '```', '> @UnrealKinoko', '@claude', 'foo@bob.example', '@other-org/platform'].join('\n');
    const n = await notify('issues', { action: 'opened', sender: person('author'), issue: issue({ body }) });
    assert.deepEqual(logins(n), ['alice']);
  });

  it('team の mention は org が一致し、対応表にあるときだけ', async () => {
    const n = await notify('issues', {
      action: 'opened',
      sender: person('author'),
      issue: issue({ body: '@KIS18-GDS-Team7/Platform @KIS18-GDS-Team7/unknown @other/platform' }),
    });
    assert.deepEqual(n.teams, [{ slug: 'platform', org: ORG, id: ID.platform }]);
    assert.deepEqual(n.users, []);
  });

  it('explicit と mention で同じ人は 1 件にする', async () => {
    const n = await notify('issue_comment', {
      action: 'created',
      sender: person('author'),
      issue: issue({ user: person('Alice') }),
      comment: { html_url: 'https://github.com/c', body: '@alice', author_association: 'MEMBER' },
    });
    assert.deepEqual(n.users, [{ login: 'Alice', id: ID.alice }]);
  });

  it('explicit で未登録の user と team は id を null にして残す', async () => {
    const n = await notify('pull_request', {
      action: 'review_requested',
      sender: person('author'),
      pull_request: pullRequest(),
      requested_reviewer: person('stranger'),
      requested_team: { slug: 'unknown-team' },
    });
    assert.deepEqual(n.users, [{ login: 'stranger', id: null }]);
    assert.deepEqual(n.teams, [{ slug: 'unknown-team', org: ORG, id: null }]);
  });
});

describe('buildNotification: 重複通知の抑止', () => {
  const botReview = (body, extra = {}) => ({
    action: 'submitted',
    sender: person('claude[bot]', { type: 'Bot' }),
    pull_request: pullRequest({ user: person('bob') }),
    review: { state: 'commented', body, html_url: 'https://github.com/r', author_association: 'NONE' },
    ...extra,
  });

  it('bot のインラインコメントだけの review は null', async () => {
    for (const body of [null, '', '  \n ']) {
      assert.equal(await notify('pull_request_review', botReview(body)), null, JSON.stringify(body));
    }
  });

  it('bot でも総評の body があれば通知し、人のインラインコメントだけの review も通知する', async () => {
    const withBody = await notify('pull_request_review', botReview('総評です'));
    assert.deepEqual(logins(withBody), ['bob']);
    assert.equal(withBody.trusted, true);

    const human = await notify('pull_request_review', botReview(null, { sender: person('alice') }));
    assert.deepEqual(logins(human), ['bob']);
  });

  it('bot の approved は body が空でも通知する', async () => {
    const payload = botReview('');
    payload.review.state = 'approved';
    assert.notEqual(await notify('pull_request_review', payload), null);
  });

  const reviewComment = (extra = {}, commentExtra = {}) => ({
    action: 'created',
    sender: person('alice'),
    pull_request: pullRequest({ user: person('Bob') }),
    comment: { html_url: 'https://github.com/c', body: '', author_association: 'MEMBER', ...commentExtra },
    ...extra,
  });

  it('review comment では PR の作者を explicit・mention の両方から外す', async () => {
    const n = await notify('pull_request_review_comment', reviewComment({}, { body: '@bob @UnrealKinoko', in_reply_to_id: 1 }), {
      getReviewCommentAuthor: async () => 'bob',
    });
    assert.deepEqual(logins(n), ['unrealkinoko']);
    // PR の作者しか宛先がなければ null
    const only = await notify('pull_request_review_comment', reviewComment({}, { body: '@bob', in_reply_to_id: 1 }), {
      getReviewCommentAuthor: async () => 'BOB',
    });
    assert.equal(only, null);
  });

  it('PR の作者の除外は review comment だけ (issue_comment では外さない)', async () => {
    const n = await notify('issue_comment', {
      action: 'created',
      sender: person('alice'),
      issue: issue({ user: person('Bob'), pull_request: { url: 'x' } }),
      comment: { html_url: 'https://github.com/c', body: '', author_association: 'MEMBER' },
    });
    assert.deepEqual(logins(n), ['Bob']);
  });

  it('onWarning があれば warning をその場で渡す (宛先が 0 件で null のときも失われない)', async () => {
    const seen = [];
    const n = await notify('pull_request_review_comment', reviewComment({}, { body: '本文', in_reply_to_id: 5 }), {
      getReviewCommentAuthor: async () => {
        throw new Error('timeout');
      },
      onWarning: (warning) => seen.push(warning),
    });
    assert.equal(n, null);
    assert.equal(seen.length, 1);
    assert.match(seen[0], /timeout/);
  });

  it('返信先でなければ getReviewCommentAuthor を呼ばない', async () => {
    let called = 0;
    const n = await notify('pull_request_review_comment', reviewComment({}, { body: '@UnrealKinoko' }), {
      getReviewCommentAuthor: async () => {
        called++;
        return 'alice';
      },
    });
    assert.equal(called, 0);
    assert.deepEqual(logins(n), ['unrealkinoko']);
  });

  it('getReviewCommentAuthor が reject しても落ちず、warning を積んで続行する', async () => {
    const n = await notify('pull_request_review_comment', reviewComment({}, { body: '@UnrealKinoko', in_reply_to_id: 5 }), {
      getReviewCommentAuthor: async () => {
        throw new Error('GitHub API が HTTP 404 を返した');
      },
    });
    assert.deepEqual(logins(n), ['unrealkinoko']);
    assert.equal(n.warnings.length, 1);
    assert.match(n.warnings[0], /HTTP 404/);
  });

  it('getReviewCommentAuthor が null を返す・注入されない場合も落ちない', async () => {
    const payload = reviewComment({}, { body: '@UnrealKinoko', in_reply_to_id: 5 });
    const a = await notify('pull_request_review_comment', payload, { getReviewCommentAuthor: async () => null });
    const b = await notify('pull_request_review_comment', payload);
    assert.deepEqual(logins(a), ['unrealkinoko']);
    assert.deepEqual(logins(b), ['unrealkinoko']);
  });

  it('IGNORED_ACTORS のときは API を呼ばない', async () => {
    let called = 0;
    const n = await notify('pull_request_review_comment', reviewComment({ sender: person('github-actions[bot]', { type: 'Bot' }) }, { in_reply_to_id: 5 }), {
      getReviewCommentAuthor: async () => {
        called++;
        return 'alice';
      },
    });
    assert.equal(n, null);
    assert.equal(called, 0);
  });
});

describe('buildNotification: trusted', () => {
  const commentBy = (association, senderExtra = {}) =>
    notify('issue_comment', {
      action: 'created',
      sender: person('outsider', senderExtra),
      issue: issue({ user: person('alice') }),
      comment: { html_url: 'https://github.com/c', body: 'hi', author_association: association },
    });

  for (const association of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    it(`author_association が ${association} なら trusted`, async () => {
      assert.equal((await commentBy(association)).trusted, true);
    });
  }
  for (const association of ['NONE', 'CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER', 'MANNEQUIN', undefined]) {
    it(`author_association が ${association} なら untrusted`, async () => {
      assert.equal((await commentBy(association)).trusted, false);
    });
  }

  it('sender が Bot なら author_association に関わらず trusted', async () => {
    assert.equal((await commentBy('NONE', { type: 'Bot' })).trusted, true);
  });

  it('主体 object は event ごとに違う (PR body、issue body、review)', async () => {
    const opened = await notify('pull_request', {
      action: 'opened',
      sender: person('outsider'),
      pull_request: pullRequest({ body: '@alice', author_association: 'NONE' }),
    });
    assert.equal(opened.trusted, false);
    const issueOpened = await notify('issues', {
      action: 'opened',
      sender: person('outsider'),
      issue: issue({ body: '@alice', author_association: 'FIRST_TIMER' }),
    });
    assert.equal(issueOpened.trusted, false);
    const review = await notify('pull_request_review', {
      action: 'submitted',
      sender: person('outsider'),
      pull_request: pullRequest({ author_association: 'MEMBER' }),
      review: { state: 'approved', body: '', html_url: 'https://github.com/r', author_association: 'NONE' },
    });
    assert.equal(review.trusted, false);
  });

  it('review_requested / assigned / merged / closed は author_association に関わらず trusted', async () => {
    const outsider = person('outsider');
    const pr = pullRequest({ author_association: 'NONE' });
    const results = await Promise.all([
      notify('pull_request', { action: 'review_requested', sender: outsider, pull_request: pr, requested_reviewer: person('alice') }),
      notify('pull_request', { action: 'assigned', sender: outsider, pull_request: pr, assignee: person('alice') }),
      notify('pull_request', { action: 'closed', sender: outsider, pull_request: { ...pr, merged: true } }),
      notify('pull_request', { action: 'closed', sender: outsider, pull_request: pr }),
      notify('issues', { action: 'assigned', sender: outsider, issue: issue({ author_association: 'NONE' }), assignee: person('alice') }),
    ]);
    assert.deepEqual(results.map((n) => n?.trusted), [true, true, true, true, true]);
  });

  it('対応表の users にある人が作者なら author_association に関わらず trusted (所属を公開していないメンバー)', async () => {
    const reviewRequestedBy = (login, association) =>
      notify('pull_request', {
        action: 'review_requested',
        sender: person(login),
        pull_request: pullRequest({ user: person(login), author_association: association }),
        requested_team: { slug: 'platform' },
      });
    const member = await reviewRequestedBy('unrealkinoko', 'CONTRIBUTOR');
    assert.equal(member.trusted, true, '対応表の key は大文字小文字を区別しない');
    assert.deepEqual(renderMessage(member).allowed_mentions, { parse: [], users: [], roles: [ID.platform] });
    assert.equal((await reviewRequestedBy('stranger', 'CONTRIBUTOR')).trusted, false);

    const commentBy = (login, association) =>
      notify('issue_comment', {
        action: 'created',
        sender: person(login),
        issue: issue({ user: person('alice') }),
        comment: { html_url: 'https://github.com/c', body: 'hi', user: person(login), author_association: association },
      });
    assert.equal((await commentBy('Bob', 'NONE')).trusted, true);
    assert.equal((await commentBy('stranger', 'NONE')).trusted, false);
  });

  it('対応表で判定するのは本文の作者で、event を起こした人ではない', async () => {
    // 対応表にある alice が、対応表に無い outsider の PR を ready_for_review にしても、本文の mention は untrusted
    const n = await notify('pull_request', {
      action: 'ready_for_review',
      sender: person('alice'),
      pull_request: pullRequest({ user: person('outsider'), body: '@Bob', author_association: 'NONE' }),
    });
    assert.equal(n.trusted, false);
  });

  it('PR の作者が起こした review_requested は PR の author_association で判定する', async () => {
    const byAuthor = (association) =>
      notify('pull_request', {
        action: 'review_requested',
        sender: person('Author'),
        pull_request: pullRequest({ author_association: association }),
        requested_team: { slug: 'platform' },
      });
    assert.equal((await byAuthor('NONE')).trusted, false);
    assert.equal((await byAuthor('FIRST_TIME_CONTRIBUTOR')).trusted, false);
    assert.equal((await byAuthor('MEMBER')).trusted, true);
    assert.deepEqual(renderMessage(await byAuthor('NONE')).allowed_mentions, { parse: [], users: [], roles: [] });
  });
});

// ---------------------------------------------------------------------------
// renderMessage
// ---------------------------------------------------------------------------

describe('renderMessage', () => {
  const baseNotification = (extra = {}) => ({
    kind: 'commented',
    trusted: true,
    users: [{ login: 'alice', id: ID.alice }],
    teams: [],
    actor: { login: 'bob', avatarUrl: 'https://avatars.example/bob.png', url: 'https://github.com/bob' },
    subject: { number: 12, title: 'タイトル', url: 'https://github.com/o/r/issues/12#issuecomment-1', isPullRequest: false },
    excerpt: '本文',
    repo: REPO,
    warnings: [],
    ...extra,
  });

  it('payload の形', () => {
    const message = renderMessage(baseNotification());
    assert.deepEqual(message, {
      content: `<@${ID.alice}> bob が #12 にコメントしました`,
      embeds: [
        {
          author: { name: 'bob', url: 'https://github.com/bob', icon_url: 'https://avatars.example/bob.png' },
          title: '#12 タイトル',
          url: 'https://github.com/o/r/issues/12#issuecomment-1',
          description: '本文',
          color: message.embeds[0].color,
          footer: { text: REPO },
        },
      ],
      allowed_mentions: { parse: [], users: [ID.alice], roles: [] },
    });
    assert.equal(typeof message.embeds[0].color, 'number');
  });

  it('kind ごとの文と色', () => {
    const actions = {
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
    const colors = new Set();
    for (const [kind, action] of Object.entries(actions)) {
      const message = renderMessage(baseNotification({ kind }));
      assert.equal(message.content, `<@${ID.alice}> bob が #12 ${action}`);
      colors.add(message.embeds[0].color);
    }
    assert.ok(colors.size >= 4, '承認・修正依頼・マージ・クローズ・その他で色を分ける');
  });

  it('user は <@ID>、team は <@&ID> で、trusted なら allowed_mentions に重複なしで入る', () => {
    const message = renderMessage(
      baseNotification({
        users: [
          { login: 'alice', id: ID.alice },
          { login: 'Alice', id: ID.alice },
          { login: 'bob', id: ID.bob },
        ],
        teams: [{ slug: 'platform', org: ORG, id: ID.platform }],
      }),
    );
    assert.equal(message.content, `<@${ID.alice}> <@${ID.bob}> <@&${ID.platform}> bob が #12 にコメントしました`);
    assert.deepEqual(message.allowed_mentions, { parse: [], users: [ID.alice, ID.bob], roles: [ID.platform] });
  });

  it('untrusted でも mention は content に出すが、allowed_mentions の users と roles は空', () => {
    const message = renderMessage(
      baseNotification({ trusted: false, teams: [{ slug: 'platform', org: ORG, id: ID.platform }] }),
    );
    assert.equal(message.content, `<@${ID.alice}> <@&${ID.platform}> bob が #12 にコメントしました`);
    assert.deepEqual(message.allowed_mentions, { parse: [], users: [], roles: [] });
  });

  it('explicit で未登録の user と team は code span で出し、allowed_mentions に入れない', () => {
    const message = renderMessage(
      baseNotification({
        users: [{ login: 'stranger', id: null }],
        teams: [{ slug: 'unknown-team', org: ORG, id: null }],
        kind: 'review_requested',
      }),
    );
    assert.equal(message.content, `\`@stranger\` \`@${ORG}/unknown-team\` bob が #12 のレビューを依頼しました`);
    assert.deepEqual(message.allowed_mentions, { parse: [], users: [], roles: [] });
  });

  it('content の操作した人は login を escape して出す (bot の [ ] を link にしない)', () => {
    const message = renderMessage(baseNotification({ actor: { login: 'claude[bot]' } }));
    assert.equal(message.content, `<@${ID.alice}> claude\\[bot\\] が #12 にコメントしました`);
  });

  it('code span に backtick を持ち込まない', () => {
    const message = renderMessage(baseNotification({ users: [{ login: 'a`b`c', id: null }] }));
    assert.equal(message.content, '`@abc` bob が #12 にコメントしました');
  });

  it('title と抜粋の @everyone・masked link・role mention は content に現れず、embed 内で無害化される', () => {
    const hostile = '@everyone @here [x](http://evil.example) <@&123456789012345678> <@123456789012345678> <#123456789012345678>';
    const message = renderMessage(baseNotification({ subject: { number: 3, title: hostile, url: 'https://github.com/o/r/pull/3', isPullRequest: true }, excerpt: hostile }));
    assert.equal(message.content, `<@${ID.alice}> bob が #3 にコメントしました`);
    const [embed] = message.embeds;
    for (const text of [embed.title, embed.description]) {
      assert.ok(!text.includes('@everyone'), text);
      assert.ok(!text.includes('@here'), text);
      assert.ok(!text.includes('[x]('), text);
      assert.ok(!/(?<!\\)[[\]<]/.test(text), `escape されていない [ ] < が残っている: ${text}`);
      assert.ok(!/@(?!\u200b)/.test(text), `zero-width space の無い @ が残っている: ${text}`);
      assert.ok(text.includes('@\u200beveryone'), text);
      assert.ok(text.includes('\\<@\u200b&123456789012345678>'), text);
    }
    // title は escape で masked link を崩す。抜粋は link を文字だけにするので URL も残らない
    assert.ok(embed.title.includes('\\[x\\]'), embed.title);
    assert.ok(!embed.description.includes('evil.example'), embed.description);
    assert.deepEqual(message.allowed_mentions, { parse: [], users: [ID.alice], roles: [] });
  });

  it('title の改行は空白にし、# と number を前に付ける', () => {
    const message = renderMessage(baseNotification({ subject: { number: 9, title: 'a\r\nb\n\n c', url: 'https://github.com/x', isPullRequest: false } }));
    assert.equal(message.embeds[0].title, '#9 a b c');
  });

  it('抜粋が空なら description を省く。HTML comment だけでも省く', () => {
    for (const excerpt of ['', '   ', '<!-- x -->', null, undefined]) {
      const [embed] = renderMessage(baseNotification({ excerpt })).embeds;
      assert.ok(!('description' in embed), JSON.stringify(excerpt));
    }
  });

  it('url が無ければ author と embed の url を省く', () => {
    const [embed] = renderMessage(
      baseNotification({ actor: { login: 'bob' }, subject: { number: 1, title: 't', isPullRequest: false } }),
    ).embeds;
    assert.deepEqual(embed.author, { name: 'bob' });
    assert.ok(!('url' in embed));
  });

  it('抜粋は 300 文字で切って … を付け、escape 後も description の上限に収まる', () => {
    const long = 'a'.repeat(301);
    const [embed] = renderMessage(baseNotification({ excerpt: long })).embeds;
    assert.equal(embed.description, `${'a'.repeat(300)}…`);

    const exact = renderMessage(baseNotification({ excerpt: 'b'.repeat(300) })).embeds[0].description;
    assert.equal(exact, 'b'.repeat(300));

    for (const ch of ['@', '*', '\\', '<']) {
      const description = renderMessage(baseNotification({ excerpt: ch.repeat(5000) })).embeds[0].description;
      assert.ok(description.length <= 4096, ch);
      assert.ok(description.length <= 601, ch);
    }
  });

  it('抜粋の切り詰めでサロゲートペアを割らない', () => {
    const [embed] = renderMessage(baseNotification({ excerpt: '😀'.repeat(301) })).embeds;
    assert.equal(embed.description, `${'😀'.repeat(300)}…`);
    assert.ok(embed.description.isWellFormed());
    const shifted = renderMessage(baseNotification({ excerpt: `a${'😀'.repeat(400)}` })).embeds[0].description;
    assert.ok(shifted.isWellFormed());
    assert.equal(Array.from(shifted).length, 301);
  });

  it('title は escape 後も 256 文字に収まり、escape の途中やサロゲートペアを割らない', () => {
    for (const title of ['a'.repeat(1000), '*'.repeat(1000), '@'.repeat(1000), '😀'.repeat(1000), '\\'.repeat(130), `${'x'.repeat(250)}😀*`]) {
      const message = renderMessage(baseNotification({ subject: { number: 123456, title, url: 'https://github.com/x', isPullRequest: false } }));
      const rendered = message.embeds[0].title;
      assert.ok(rendered.length <= 256, `${title.slice(0, 5)}: ${rendered.length}`);
      assert.ok(rendered.isWellFormed());
      assert.ok(rendered.startsWith('#123456 '));
      assert.ok(!/(^|[^\\])(\\\\)*\\$/.test(rendered.replace(/…$/, '')), '末尾に孤立した backslash が無い');
    }
    // 収まるなら切らない
    const fits = renderMessage(baseNotification({ subject: { number: 1, title: 'a'.repeat(100), url: 'https://github.com/x', isPullRequest: false } })).embeds[0].title;
    assert.equal(fits, `#1 ${'a'.repeat(100)}`);
  });

  it('PR や issue の number も title に含める', () => {
    assert.equal(renderMessage(baseNotification()).embeds[0].title, '#12 タイトル');
  });
});

describe('escapeMarkdown / formatExcerpt', () => {
  it('Discord の markdown に効く文字を escape する', () => {
    assert.equal(escapeMarkdown('*a* _b_ ~c~ `d` ||e|| [f]'), '\\*a\\* \\_b\\_ \\~c\\~ \\`d\\` \\|\\|e\\|\\| \\[f\\]');
    assert.equal(escapeMarkdown('a\\b'), 'a\\\\b');
    assert.equal(escapeMarkdown('<@123>'), '\\<@\u200b123>');
  });

  it('行頭の >、#、-# だけ escape し、行の途中は変えない', () => {
    assert.equal(escapeMarkdown('> q\n>>> r\n  # h\n## h\n-# small'), '\\> q\n\\>>> r\n  \\# h\n\\## h\n-\\# small');
    assert.equal(escapeMarkdown('a > b, #12, f(x)'), 'a > b, #12, f(x)');
  });

  it('@ の直後に zero-width space を入れる', () => {
    assert.equal(escapeMarkdown('@everyone @here'), '@\u200beveryone @\u200bhere');
  });

  it('null / undefined は空文字', () => {
    assert.equal(escapeMarkdown(null), '');
    assert.equal(escapeMarkdown(undefined), '');
  });

  it('formatExcerpt: HTML comment を除去 → trim → 3 行以上の改行を 2 行に', () => {
    assert.equal(formatExcerpt('<!-- c -->\n\n  本文1\n\n\n\n本文2\r\n\r\n\r\n本文3  \n'), '本文1\n\n本文2\n\n本文3');
    assert.equal(formatExcerpt('a<!-- 複数\n行 -->b'), 'ab');
    assert.equal(formatExcerpt(null), '');
  });

  it('formatExcerpt: HTML の tag と画像を取り除き、link を文字だけにする (Claude Code の作業中のコメント)', () => {
    const body =
      'Claude Code is working… <img src="https://github.com/user-attachments/assets/x" width="14px" height="14px" style="vertical-align: middle; margin-left: 4px;" />\n\n' +
      "I'll analyze this and get back to you.\n\n" +
      '[View job run](https://github.com/o/r/actions/runs/1)';
    assert.equal(formatExcerpt(body), "Claude Code is working…\n\nI'll analyze this and get back to you.\n\nView job run");
  });

  it('formatExcerpt: 段落を区切る要素の tag は改行、それ以外の tag は取り除く', () => {
    assert.equal(formatExcerpt('<details><summary>概要</summary>本文</details>'), '概要\n本文');
    assert.equal(formatExcerpt('a<br>b<br/>c<BR />d'), 'a\nb\nc\nd');
    assert.equal(formatExcerpt('<b>太字</b>と<a href="https://x">link</a>'), '太字とlink');
  });

  it('formatExcerpt: 画像は取り除き、link の title と url の ( ) も扱う', () => {
    assert.equal(formatExcerpt('見て ![image](https://a/b.png) と [Issue](https://github.com/o/r/issues/1 "title")'), '見て  と Issue');
    assert.equal(formatExcerpt('[wiki](https://e.example/a_(b)) です'), 'wiki です');
    assert.equal(formatExcerpt('[空]() と [ref][1] と [x]'), '空 と [ref][1] と [x]');
  });

  it('formatExcerpt: tag の形でない <@id>・<https://…>・比較の < は残す (escape で無害化する)', () => {
    assert.equal(formatExcerpt('<@123456789012345678> <https://example.com> <a@example.com> 1 < 2 > 0'), '<@123456789012345678> <https://example.com> <a@example.com> 1 < 2 > 0');
  });

  it('formatExcerpt: link の表示文字にある inline code は残して link を文字だけにする', () => {
    assert.equal(formatExcerpt('見て [`a.ts`](https://x.example/a) です'), '見て `a.ts` です');
    assert.equal(formatExcerpt('[`a` と `b`](https://x.example/a) と ![`c`](https://x.example/c.png)'), '`a` と `b` と');
  });

  it('formatExcerpt: 入力にある placeholder の文字は取り除き、inline code の復元を乱さない', () => {
    assert.equal(formatExcerpt('a\uE0000\uE001 `x` [l](u)'), 'a0 `x` l');
  });

  it('formatExcerpt: code block と inline code の中は変えない', () => {
    const body = '`<div>` と `[a](b)` を使う\n```html\n<b>x</b> [a](b)\n```\n[a](b) <b>y</b>';
    assert.equal(formatExcerpt(body), '`<div>` と `[a](b)` を使う\n```html\n<b>x</b> [a](b)\n```\na y');
  });
});

// ---------------------------------------------------------------------------
// webhook URL と fork の判定
// ---------------------------------------------------------------------------

describe('parseWebhookUrl', () => {
  it('Discord の webhook URL に wait=true を足し、既存の query を残す', () => {
    const url = parseWebhookUrl('https://discord.com/api/webhooks/123456789012345678/abc_DEF-123');
    assert.equal(url.href, 'https://discord.com/api/webhooks/123456789012345678/abc_DEF-123?wait=true');
    const thread = parseWebhookUrl(' https://discordapp.com/api/webhooks/1/x?thread_id=99&wait=false ');
    assert.equal(thread.searchParams.get('thread_id'), '99');
    assert.equal(thread.searchParams.get('wait'), 'true');
    assert.equal(thread.hostname, 'discordapp.com');
  });

  for (const [name, raw] of [
    ['未設定', undefined],
    ['空', ''],
    ['URL でない', 'not a url'],
    ['http', 'http://discord.com/api/webhooks/1/x'],
    ['host が違う', 'https://example.com/api/webhooks/1/x'],
    ['host の suffix だけ一致', 'https://discord.com.evil.example/api/webhooks/1/x'],
    ['host の prefix だけ一致', 'https://evildiscord.com/api/webhooks/1/x'],
    ['userinfo で host を偽装', 'https://discord.com@evil.example/api/webhooks/1/x'],
    ['userinfo あり', 'https://user:pass@discord.com/api/webhooks/1/x'],
    ['port あり', 'https://discord.com:8443/api/webhooks/1/x'],
    ['path が違う', 'https://discord.com/api/channels/1/x'],
    ['id が数字でない', 'https://discord.com/api/webhooks/abc/x'],
    ['token が無い', 'https://discord.com/api/webhooks/1'],
    ['path が長い', 'https://discord.com/api/webhooks/1/x/extra'],
    ['path の前に余分', 'https://discord.com/x/api/webhooks/1/x'],
  ]) {
    it(`${name}は null`, () => {
      assert.equal(parseWebhookUrl(raw), null);
    });
  }
});

describe('isForkPullRequestEvent', () => {
  const payload = (headRepo) => ({ repository, pull_request: { head: { repo: headRepo } } });

  it('PR 系の event で head が別の repo なら fork', () => {
    for (const eventName of ['pull_request', 'pull_request_review', 'pull_request_review_comment']) {
      assert.equal(isForkPullRequestEvent(eventName, payload({ full_name: 'someone/Kinchan' })), true);
      assert.equal(isForkPullRequestEvent(eventName, payload(null)), true, 'fork が削除された PR');
      assert.equal(isForkPullRequestEvent(eventName, payload({ full_name: REPO })), false);
      assert.equal(isForkPullRequestEvent(eventName, payload({ full_name: REPO.toLowerCase() })), false);
    }
  });

  it('それ以外の event は fork でも対象 (secret が渡る)', () => {
    for (const eventName of ['issue_comment', 'issues']) {
      assert.equal(isForkPullRequestEvent(eventName, payload({ full_name: 'someone/Kinchan' })), false);
    }
  });
});

// ---------------------------------------------------------------------------
// main.mjs: Discord への POST
// ---------------------------------------------------------------------------

describe('postWithRetry', () => {
  const URL_WITH_TOKEN = 'https://discord.com/api/webhooks/123456789012345678/SECRET_TOKEN?wait=true';
  const json = (status, body, headers = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  // responses を順に返す fetch と、待った時間を記録する sleep
  const harness = (responses) => {
    const calls = [];
    const sleeps = [];
    const retries = [];
    const queue = [...responses];
    return {
      calls,
      sleeps,
      retries,
      post: () =>
        postWithRetry({
          url: URL_WITH_TOKEN,
          body: { content: 'x' },
          fetchImpl: async (url, init) => {
            calls.push({ url, init });
            const next = queue.shift();
            if (next instanceof Error) throw next;
            return next;
          },
          sleepImpl: async (ms) => {
            sleeps.push(ms);
          },
          onRetry: (info) => retries.push(info),
        }),
    };
  };

  it('成功したら 1 回で終わる。POST の形式を確認する', async () => {
    const h = harness([json(200, { id: '1' })]);
    const result = await h.post();
    assert.deepEqual(result, { status: 200, attempts: 1 });
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].url, URL_WITH_TOKEN);
    assert.equal(h.calls[0].init.method, 'POST');
    assert.equal(h.calls[0].init.headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(h.calls[0].init.body), { content: 'x' });
    assert.deepEqual(h.sleeps, []);
  });

  it('204 も成功', async () => {
    const h = harness([new Response(null, { status: 204 })]);
    assert.equal((await h.post()).status, 204);
  });

  it('429 は body の retry_after (秒) だけ待って再試行する', async () => {
    const h = harness([json(429, { message: 'You are being rate limited.', retry_after: 0.5, global: false }), json(200, {})]);
    assert.deepEqual(await h.post(), { status: 200, attempts: 2 });
    assert.deepEqual(h.sleeps, [500]);
    assert.equal(h.retries.length, 1);
  });

  it('429 で body に retry_after が無ければ Retry-After header を使う', async () => {
    const h = harness([new Response('rate limited', { status: 429, headers: { 'retry-after': '3' } }), json(200, {})]);
    await h.post();
    assert.deepEqual(h.sleeps, [3000]);
  });

  it('429 でどちらも無ければ backoff を使う', async () => {
    const h = harness([new Response('', { status: 429 }), json(200, {})]);
    await h.post();
    assert.deepEqual(h.sleeps, [BACKOFF_MS[0]]);
  });

  it('待ち時間は 1 回 10 秒を上限にする', async () => {
    const h = harness([json(429, { retry_after: 120 }), json(200, {})]);
    await h.post();
    assert.deepEqual(h.sleeps, [MAX_WAIT_MS]);
    assert.equal(MAX_WAIT_MS, 10_000);
  });

  it('5xx は 1s → 2s の backoff で再試行し、合計 3 回で成功すれば成功', async () => {
    const h = harness([json(502, {}), json(503, {}), json(200, {})]);
    assert.deepEqual(await h.post(), { status: 200, attempts: 3 });
    assert.deepEqual(h.sleeps, [1000, 2000]);
  });

  it('5xx が 3 回続いたら PostError。4 回目は試さない', async () => {
    const h = harness([json(500, {}), json(500, {}), json(500, { code: 0, message: 'Internal' }), json(200, {})]);
    await assert.rejects(h.post(), (error) => {
      assert.ok(error instanceof PostError);
      assert.equal(error.status, 500);
      assert.match(error.message, /HTTP 500/);
      return true;
    });
    assert.equal(h.calls.length, 3);
    assert.deepEqual(h.sleeps, [1000, 2000]);
  });

  it('network error も backoff で再試行し、message に URL や token を出さない', async () => {
    const networkError = Object.assign(new TypeError(`fetch failed for ${URL_WITH_TOKEN}`), { cause: { code: 'ECONNRESET' } });
    const h = harness([networkError, networkError, networkError]);
    await assert.rejects(h.post(), (error) => {
      assert.ok(error instanceof PostError);
      assert.equal(error.status, null);
      assert.match(error.message, /ECONNRESET/);
      assert.ok(!error.message.includes('SECRET_TOKEN'));
      assert.ok(!error.message.includes('discord.com'));
      return true;
    });
    assert.equal(h.calls.length, 3);
    assert.deepEqual(h.sleeps, [1000, 2000]);
    for (const retry of h.retries) assert.ok(!retry.message.includes('SECRET_TOKEN'));
  });

  it('他の 4xx は再試行せず、HTTP status と Discord の code・message だけを出す', async () => {
    const h = harness([json(400, { code: 50035, message: 'Invalid Form Body', errors: { content: { _errors: [{ message: 'SECRET_TOKEN' }] } } }), json(200, {})]);
    await assert.rejects(h.post(), (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.message, 'Discord の webhook が失敗した: HTTP 400 code=50035 message=Invalid Form Body');
      return true;
    });
    assert.equal(h.calls.length, 1);
    assert.deepEqual(h.sleeps, []);
  });

  it('body が JSON でない 4xx は status だけ出す', async () => {
    const h = harness([new Response('<html>SECRET_TOKEN</html>', { status: 404 })]);
    await assert.rejects(h.post(), (error) => {
      assert.equal(error.message, 'Discord の webhook が失敗した: HTTP 404');
      return true;
    });
  });
});

describe('createReviewCommentAuthorFetcher', () => {
  const make = (fetchImpl) =>
    createReviewCommentAuthorFetcher({ apiUrl: 'https://api.github.example/', repoFullName: REPO, token: 'tok', fetchImpl });

  it('GET /repos/{owner}/{repo}/pulls/comments/{id} で作者の login を返す', async () => {
    let seen;
    const author = await make(async (url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify({ user: { login: 'alice' } }), { status: 200 });
    })(42);
    assert.equal(author, 'alice');
    assert.equal(seen.url, `https://api.github.example/repos/${ORG}/Kinchan/pulls/comments/42`);
    assert.equal(seen.init.headers.authorization, 'Bearer tok');
    assert.equal(seen.init.headers.accept, 'application/vnd.github+json');
    assert.equal(seen.init.headers['x-github-api-version'], '2022-11-28');
  });

  it('200 以外は reject する (token は message に出さない)', async () => {
    await assert.rejects(make(async () => new Response('{}', { status: 404 }))(1), /HTTP 404/);
    await assert.rejects(
      make(async () => {
        throw new TypeError('fetch failed: Bearer tok');
      })(1),
      (error) => !error.message.includes('tok'),
    );
  });

  it('id や repo が不正なら request を出さずに reject する', async () => {
    let called = 0;
    const fetchImpl = async () => {
      called++;
      return new Response('{}', { status: 200 });
    };
    await assert.rejects(make(fetchImpl)('../x'));
    await assert.rejects(
      createReviewCommentAuthorFetcher({ apiUrl: 'https://a.example', repoFullName: 'bad', token: 't', fetchImpl })(1),
    );
    assert.equal(called, 0);
  });
});

// ---------------------------------------------------------------------------
// main.mjs: run (event file から POST まで)
// ---------------------------------------------------------------------------

describe('run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'discord-notify-test-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  const WEBHOOK = 'https://discord.com/api/webhooks/123456789012345678/SECRET_TOKEN';
  const eventFile = (name, payload) => {
    const path = join(dir, `${name}.json`);
    writeFileSync(path, JSON.stringify({ repository, ...payload }));
    return path;
  };
  const issueCommentEvent = (extra = {}) => ({
    action: 'created',
    sender: person('bob'),
    issue: issue({ user: person('alice') }),
    comment: { html_url: 'https://github.com/c', body: '本文', author_association: 'MEMBER' },
    ...extra,
  });

  // console.log / console.error を捕まえて run を実行する
  const capture = async (env, options) => {
    const out = [];
    const err = [];
    const originalLog = console.log;
    const originalError = console.error;
    console.log = (...args) => out.push(args.join(' '));
    console.error = (...args) => err.push(args.join(' '));
    try {
      const code = await run(env, options);
      return { code, out, err };
    } finally {
      console.log = originalLog;
      console.error = originalError;
    }
  };
  const baseEnv = (path, extra = {}) => ({
    GITHUB_EVENT_NAME: 'issue_comment',
    GITHUB_EVENT_PATH: path,
    DISCORD_NOTIFY_MAP: JSON.stringify({ users: { alice: ID.alice } }),
    ...extra,
  });

  it('DRY_RUN では webhook URL なしで payload を stdout に出し、log は stderr に出す', async () => {
    const path = eventFile('dry', issueCommentEvent());
    const { code, out, err } = await capture(baseEnv(path, { DISCORD_NOTIFY_DRY_RUN: '1' }), {
      fetchImpl: async () => assert.fail('dry-run は送信しない'),
    });
    assert.equal(code, 0);
    const message = JSON.parse(out.join('\n'));
    assert.equal(message.content, `<@${ID.alice}> bob が #5 にコメントしました`);
    assert.deepEqual(message.allowed_mentions, { parse: [], users: [ID.alice], roles: [] });
    assert.deepEqual(err, []);
  });

  it('DISCORD_WEBHOOK_URL が空なら notice を出して正常終了する', async () => {
    const path = eventFile('nowebhook', issueCommentEvent());
    const { code, out } = await capture(baseEnv(path, { DISCORD_WEBHOOK_URL: '' }), {
      fetchImpl: async () => assert.fail('送信しない'),
    });
    assert.equal(code, 0);
    assert.match(out.join('\n'), /^::notice::/);
  });

  it('webhook URL が不正なら error を出して exit 1 (URL は出さない)', async () => {
    const path = eventFile('badwebhook', issueCommentEvent());
    const bad = 'https://evil.example/api/webhooks/123456789012345678/SECRET_TOKEN';
    const { code, out } = await capture(baseEnv(path, { DISCORD_WEBHOOK_URL: bad }), {
      fetchImpl: async () => assert.fail('送信しない'),
    });
    assert.equal(code, 1);
    assert.match(out.join('\n'), /^::error::/);
    assert.ok(!out.join('\n').includes('SECRET_TOKEN'));
    assert.ok(!out.join('\n').includes('evil.example'));
  });

  it('fork の PR の pull_request_review は notice を出して正常終了する', async () => {
    const path = eventFile('fork', {
      action: 'submitted',
      sender: person('alice'),
      pull_request: pullRequest({ head: { repo: { full_name: 'someone/Kinchan' } } }),
      review: { state: 'approved', body: '', html_url: 'https://github.com/r', author_association: 'MEMBER' },
    });
    const { code, out } = await capture(baseEnv(path, { GITHUB_EVENT_NAME: 'pull_request_review', DISCORD_WEBHOOK_URL: WEBHOOK }), {
      fetchImpl: async () => assert.fail('送信しない'),
    });
    assert.equal(code, 0);
    assert.match(out.join('\n'), /^::notice::/);
  });

  it('fork の PR の pull_request は notice を出して正常終了する', async () => {
    const path = eventFile('fork-pr', {
      action: 'review_requested',
      sender: person('alice'),
      pull_request: pullRequest({ head: { repo: { full_name: 'someone/Kinchan' } } }),
      requested_reviewer: person('bob'),
    });
    const { code, out } = await capture(baseEnv(path, { GITHUB_EVENT_NAME: 'pull_request', DISCORD_WEBHOOK_URL: WEBHOOK }), {
      fetchImpl: async () => assert.fail('送信しない'),
    });
    assert.equal(code, 0);
    assert.match(out.join('\n'), /^::notice::/);
  });

  it('通知対象なしなら送信せず正常終了する', async () => {
    const path = eventFile('nobody', issueCommentEvent({ sender: person('alice') }));
    const { code, out } = await capture(baseEnv(path, { DISCORD_WEBHOOK_URL: WEBHOOK }), {
      fetchImpl: async () => assert.fail('送信しない'),
    });
    assert.equal(code, 0);
    assert.match(out.join('\n'), /通知対象なし/);
  });

  it('送信に成功したら kind・番号・人数・trusted だけを log に出す (ID や URL は出さない)', async () => {
    const path = eventFile('ok', issueCommentEvent());
    const requests = [];
    const { code, out } = await capture(baseEnv(path, { DISCORD_WEBHOOK_URL: WEBHOOK }), {
      fetchImpl: async (url, init) => {
        requests.push({ url, init });
        return new Response('{}', { status: 200 });
      },
    });
    assert.equal(code, 0);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url.href, `${WEBHOOK}?wait=true`);
    const text = out.join('\n');
    assert.match(text, /kind=commented #5 users=1 roles=0 trusted=true/);
    for (const secret of [ID.alice, 'SECRET_TOKEN', 'alice']) assert.ok(!text.includes(secret), secret);
  });

  it('map の warning を ::warning:: で出す (値は出さない)', async () => {
    const path = eventFile('warn', issueCommentEvent());
    const { out } = await capture(
      baseEnv(path, { DISCORD_WEBHOOK_URL: WEBHOOK, DISCORD_NOTIFY_MAP: JSON.stringify({ users: { alice: ID.alice, broken: 'x-secret-x' } }) }),
      { fetchImpl: async () => new Response('{}', { status: 200 }) },
    );
    const text = out.join('\n');
    assert.match(text, /^::warning::.*broken/m);
    assert.ok(!text.includes('x-secret-x'));
  });

  it('送信に失敗したら ::error:: に status と code・message だけを出して exit 1', async () => {
    const path = eventFile('fail', issueCommentEvent());
    const { code, out } = await capture(baseEnv(path, { DISCORD_WEBHOOK_URL: WEBHOOK }), {
      fetchImpl: async () => new Response(JSON.stringify({ code: 10015, message: 'Unknown Webhook' }), { status: 404 }),
    });
    assert.equal(code, 1);
    const text = out.join('\n');
    assert.match(text, /^::error::.*HTTP 404 code=10015 message=Unknown Webhook/m);
    for (const secret of ['SECRET_TOKEN', '123456789012345678', 'discord.com']) assert.ok(!text.includes(secret), secret);
  });

  it('返信先の取得に失敗しても通知は送る (warning を出す)', async () => {
    const path = eventFile('reply', {
      action: 'created',
      sender: person('alice'),
      pull_request: pullRequest({ user: person('author') }),
      comment: { html_url: 'https://github.com/c', body: '@bob', in_reply_to_id: 9, author_association: 'MEMBER' },
    });
    const posts = [];
    const { code, out } = await capture(
      baseEnv(path, {
        GITHUB_EVENT_NAME: 'pull_request_review_comment',
        DISCORD_WEBHOOK_URL: WEBHOOK,
        DISCORD_NOTIFY_MAP: JSON.stringify({ users: { bob: ID.bob } }),
      }),
      {
        fetchImpl: async (url, init) => {
          if (String(url).includes('/pulls/comments/')) return new Response('{}', { status: 404 });
          posts.push(JSON.parse(init.body));
          return new Response('{}', { status: 200 });
        },
      },
    );
    assert.equal(code, 0);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].content, `<@${ID.bob}> alice が #7 にレビューコメントを付けました`);
    assert.match(out.join('\n'), /^::warning::.*返信先/m);
  });

  it('返信先の取得に失敗して宛先が 0 件になっても warning を出す', async () => {
    const path = eventFile('reply-null', {
      action: 'created',
      sender: person('alice'),
      pull_request: pullRequest({ user: person('author') }),
      comment: { html_url: 'https://github.com/c', body: '返信です', in_reply_to_id: 9, author_association: 'MEMBER' },
    });
    const { code, out } = await capture(
      baseEnv(path, { GITHUB_EVENT_NAME: 'pull_request_review_comment', DISCORD_WEBHOOK_URL: WEBHOOK }),
      { fetchImpl: async () => new Response('{}', { status: 403 }) },
    );
    assert.equal(code, 0);
    const text = out.join('\n');
    assert.match(text, /^::warning::.*返信先.*HTTP 403/m);
    assert.match(text, /通知対象なし/);
  });

  it('event file が読めなければ error を出して exit 1', async () => {
    const { code, out } = await capture(baseEnv(join(dir, 'missing.json'), { DISCORD_WEBHOOK_URL: WEBHOOK }));
    assert.equal(code, 1);
    assert.match(out.join('\n'), /^::error::/);
  });

  it('GITHUB_EVENT_NAME と GITHUB_EVENT_PATH が無ければ exit 1', async () => {
    const { code } = await capture({ DISCORD_WEBHOOK_URL: WEBHOOK });
    assert.equal(code, 1);
  });

  it('log の改行は workflow command として解釈されないよう escape する', async () => {
    const path = eventFile('newline', issueCommentEvent());
    const { out } = await capture(baseEnv(path, { DISCORD_WEBHOOK_URL: WEBHOOK }), {
      fetchImpl: async () => new Response(JSON.stringify({ code: 1, message: 'a\n::error::injected' }), { status: 400 }),
    });
    assert.equal(out.length, 1);
    assert.ok(out[0].includes('%0A'));
  });
});
