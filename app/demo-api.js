// 確認用ページだけで使う仮の API。データはメモリに持ち、読み込み直すと戻る。
(() => {
  const jp = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';
  const today = jp(new Date()).slice(0, 10);
  const shiftDay = (n) => jp(new Date(Date.parse(today + 'T00:00:00+09:00') + n * 86400e3)).slice(0, 10);
  const user = { id: 1, name: '開発用ユーザー' };
  let status = 'OFF_DUTY', nextId = 100;
  const records = [], shifts = [], requests = [], histories = {};
  const at = (date, time) => date + 'T' + time + '+09:00';
  const addShift = (date, start_time, end_time) => shifts.push({ id: nextId++, user, work_date: date, start_time, end_time,
    status: 'PUBLISHED', deleted_at: null, is_worked: date < today, is_in_progress: false });
  const addRecord = (date, punches) => {
    const r = { id: nextId++, user, target_date: date, punches: punches.map(([type, punched_at]) => ({ type, punched_at })) };
    records.push(r); return r;
  };
  const totals = (r) => {
    const m = (p) => Math.floor(Date.parse(p.punched_at) / 60000);
    let work = 0, rest = 0, prev = null;
    for (const p of r.punches) {
      if (prev) {
        const span = m(p) - m(prev);
        if (prev.type === 'CLOCK_IN' || prev.type === 'BREAK_END') work += span; else rest += span;
      }
      prev = p;
    }
    return { ...r, work_minutes: work, break_minutes: rest };
  };
  for (const n of [-1, -2, -5]) {
    const d = shiftDay(n); addShift(d, '09:00', '18:00');
    addRecord(d, [['CLOCK_IN', at(d, '08:58:12')], ['BREAK_START', at(d, '12:00:05')], ['BREAK_END', at(d, '13:00:20')], ['CLOCK_OUT', at(d, '18:03:41')]]);
  }
  const night = shiftDay(-8); addShift(night, '22:00', '06:00');
  addRecord(night, [['CLOCK_IN', at(night, '21:57:30')], ['CLOCK_OUT', at(shiftDay(-7), '06:01:08')]]);
  addShift(shiftDay(1), '09:00', '18:00');
  addShift(shiftDay(3), '09:00', '18:00'); addShift(shiftDay(5), '13:00', '22:00');
  const others = [{ id: 2, name: '仮の従業員A' }, { id: 3, name: '仮の従業員B' }];
  const otherShifts = [];
  const addOther = (n, who, start_time, end_time) => otherShifts.push({ id: nextId++, user: others[who], work_date: shiftDay(n), start_time, end_time,
    status: 'PUBLISHED', deleted_at: null, is_worked: n < 0, is_in_progress: false });
  for (const n of [-5, -2, 1, 3, 4]) addOther(n, 0, '10:00', '19:00');
  for (const n of [-1, 1, 5]) addOther(n, 1, '22:00', '06:00');
  addOther(1, 0, '20:00', '22:00');
  // 1 つ目は月をまたぐ対象期間、2 つ目は公開済みのシフトが無い対象期間
  const unit = { id: 1, name: '開発用の所属単位' };
  const monthStart = (n) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + n, 1));
  const ymd = (d) => d.toISOString().slice(0, 10);
  const makePeriod = (id, from, to) => ({ id, organization_unit: unit, target_start_date: from, target_end_date: to,
    acceptance_start_at: at(from, '00:00:00'), acceptance_end_at: at(from, '00:00:00'), is_accepting: false });
  const midNext = ymd(monthStart(1)).slice(0, 8) + '15';
  const periods = [makePeriod(1, ymd(monthStart(0)), midNext), makePeriod(2, midNext.slice(0, 8) + '16', ymd(new Date(monthStart(2) - 86400e3))),
    makePeriod(3, ymd(monthStart(2)), ymd(monthStart(2)).slice(0, 8) + '15')];
  // シフト希望は 2 つ目と 3 つ目の対象期間で受け付ける
  for (const p of periods.slice(1)) Object.assign(p, { is_accepting: true, acceptance_start_at: at(shiftDay(-7), '00:00:00'), acceptance_end_at: at(shiftDay(7), '00:00:00') });
  const hopeDay = (n) => midNext.slice(0, 8) + (15 + n);
  const hope = (id, date, start, end, status, more = {}) => ({ id, user, preferred_date: date, preferred_start_time: start, preferred_end_time: end,
    submitted_at: status === 'DRAFT' ? null : at(shiftDay(-1), '11:00:00'), status, rejection_reason: '', shift: null, ...more });
  const hopes = [
    hope(1, hopeDay(1), '09:00', '18:00', 'PENDING'), hope(2, hopeDay(2), '22:00', '06:00', 'DRAFT'),
    hope(3, hopeDay(3), '09:00', '18:00', 'APPROVED', { shift: 1 }), hope(4, hopeDay(4), '13:00', '22:00', 'REJECTED', { rejection_reason: '仮の却下理由' }),
    hope(5, hopeDay(5), '09:00', '18:00', 'WITHDRAWN'), hope(6, shiftDay(1), '09:00', '18:00', 'APPROVED', { shift: 1 }),
  ];
  const shiftOn = (n) => shifts.find((x) => x.work_date === shiftDay(n)).id;
  const change = (id, n, to, start, end, status, more = {}) => ({ id, shift: shiftOn(n), new_work_date: shiftDay(to), new_start_time: start, new_end_time: end,
    request_reason: '仮の申請', submitted_at: at(shiftDay(-id), '10:00:00'), status, rejection_reason: '', shift_change_history: null, ...more });
  const changes = [
    change(1, 3, 4, '09:00', '18:00', 'PENDING'),
    change(2, 5, 5, '09:00', '18:00', 'REJECTED', { rejection_reason: '仮の却下理由' }),
    change(3, -1, -1, '09:00', '18:00', 'APPROVED', { shift_change_history: { previous_work_date: shiftDay(-1), previous_start_time: '13:00', previous_end_time: '22:00' } }),
  ];
  const fixed = records[1];
  requests.push({ id: 1, user, target_date: fixed.target_date, corrected_punches: fixed.punches, request_reason: '退勤の打刻を忘れたため',
    submitted_at: at(shiftDay(-1), '09:10:00'), status: 'APPROVED', rejection_reason: '', attendance_record: fixed.id });
  requests.push({ id: 2, user, target_date: records[2].target_date, corrected_punches: records[2].punches, request_reason: '仮の申請',
    submitted_at: at(shiftDay(-1), '09:20:00'), status: 'PENDING', rejection_reason: '', attendance_record: null });
  requests.push({ id: 3, user, target_date: records[3].target_date, corrected_punches: [
    { type: 'CLOCK_IN', punched_at: at(night, '21:30:00') }, { type: 'CLOCK_OUT', punched_at: at(shiftDay(-7), '07:00:00') }],
    request_reason: '仮の申請', submitted_at: at(shiftDay(-6), '09:00:00'), status: 'REJECTED', rejection_reason: '仮の却下理由', attendance_record: null });
  histories[fixed.id] = [{ id: 1, attendance_record: fixed.id, target_user: user, corrector: { id: 2, name: '仮の勤怠管理者' },
    corrected_at: at(shiftDay(-1), '10:00:00'), correction_reason: '退勤の打刻を忘れたため', request: 1, replaced_punches: fixed.punches.slice(0, 3) }];
  const other = others[0];
  const deleted = { id: 901, user, work_date: shiftDay(2), start_time: '09:00', end_time: '18:00', status: 'PUBLISHED', deleted_at: at(shiftDay(-1), '15:00:00'), is_worked: false, is_in_progress: false };
  const managedRequest = { id: 902, user: other, target_date: shiftDay(-2), corrected_punches: [], request_reason: '仮の申請', submitted_at: at(shiftDay(-1), '13:00:00'), status: 'PENDING', rejection_reason: '', attendance_record: null };
  const notifications = [
    ['シフト日時変更申請が却下されました。理由：仮の却下理由', -1, '18:00:00', 'SHIFT_RESCHEDULE_REQUEST', 2],
    ['シフト希望が却下されました。理由：仮の却下理由', -1, '17:00:00', 'SHIFT_PREFERENCE', 4],
    ['公開済みのシフトが変更されました。', -1, '16:00:00', 'SHIFT', shiftOn(3)],
    ['公開済みのシフトが変更されました。', -1, '14:00:00', 'SHIFT', deleted.id],
    ['仮の従業員Aさんが勤怠修正申請を送信しました。', -1, '13:00:00', 'ATTENDANCE_CORRECTION_REQUEST', managedRequest.id],
    ['勤怠記録が修正されました。', -1, '10:00:00', 'ATTENDANCE_RECORD', fixed.id],
    ['勤怠修正申請が却下されました。理由：仮の却下理由', -5, '09:00:00', 'ATTENDANCE_CORRECTION_REQUEST', 3],
    ['公開済みのシフトが変更されました。', -6, '09:00:00', 'SHIFT', 99999],
    ['対象期間のシフトが公開されました。', -9, '18:00:00', null, null],
  ].map(([content, n, time, target_type, target_id], i) => ({ id: i + 1, content, created_at: at(shiftDay(n), time), target_type, target_id }));
  const allowed = { CLOCK_IN: ['OFF_DUTY', 'ON_DUTY'], CLOCK_OUT: ['ON_DUTY', 'OFF_DUTY'], BREAK_START: ['ON_DUTY', 'ON_BREAK'], BREAK_END: ['ON_BREAK', 'ON_DUTY'] };
  function respond(method, url, body) {
    const from = url.searchParams.get('period_start') ?? '', to = url.searchParams.get('period_end') ?? '9999';
    const within = (rows, key) => rows.filter((r) => r[key] >= from && r[key] <= to);
    const path = url.pathname.replace('/api/v1', '');
    if (method === 'GET' && path === '/me/shifts') return [200, within(shifts, 'work_date')];
    if (method === 'GET' && path === '/me/organization-unit/shift-preference-periods') return [200, periods];
    if (method === 'GET' && path === '/me/organization-unit/shifts') return [200, within([...shifts, ...otherShifts], 'work_date')];
    if (method === 'GET' && path === '/me/shift-reschedule-requests') {
      const statuses = url.searchParams.getAll('statuses');
      const before = (x) => x.shift_change_history?.previous_work_date ?? shifts.find((y) => y.id === x.shift).work_date;
      return [200, changes.filter((x) => before(x) >= from && before(x) <= to && (!statuses.length || statuses.includes(x.status)))];
    }
    if (method === 'POST' && path === '/me/shift-reschedule-requests') {
      const input = JSON.parse(body);
      if (changes.some((x) => x.shift === input.shift && x.status === 'PENDING')) return [409, { code: 'PENDING_REQUEST_EXISTS', message: '' }];
      changes.push({ id: nextId++, ...input, submitted_at: jp(new Date()), status: 'PENDING', rejection_reason: '', shift_change_history: null });
      return [201, null];
    }
    if (method === 'GET' && path === '/me/notifications') return [200, notifications];
    if (method === 'GET' && path === '/shifts/901') return [200, deleted];
    if (method === 'GET' && path === '/attendance-correction-requests/902') return [200, managedRequest];
    const rec = path.match(/^\/attendance-records\/(\d+)$/);
    const record = rec && records.find((x) => x.id === Number(rec[1]));
    if (method === 'GET' && record) return [200, totals(record)];
    if (method === 'GET' && path === '/me/shift-preferences') return [200, within(hopes, 'preferred_date')];
    if (method === 'POST' && path === '/me/shift-preferences') {
      const input = JSON.parse(body);
      const active = (d) => hopes.find((x) => x.preferred_date === d && x.status !== 'WITHDRAWN');
      const fixedStatuses = ['APPROVED', 'REJECTED', ...(input.status === 'DRAFT' ? ['PENDING'] : [])];
      if (!periods.find((p) => p.id === input.shift_preference_period)?.is_accepting) return [409, { code: 'OUTSIDE_ACCEPTANCE_PERIOD', message: '' }];
      if (input.shift_preferences.some((x) => fixedStatuses.includes(active(x.preferred_date)?.status))) return [409, { code: 'SHIFT_PREFERENCE_NOT_EDITABLE', message: '' }];
      for (const x of input.shift_preferences) {
        let h = active(x.preferred_date);
        if (!h) { h = hope(nextId++, x.preferred_date, '', '', 'DRAFT'); hopes.push(h); }
        Object.assign(h, x, { status: input.status, submitted_at: input.status === 'DRAFT' ? null : jp(new Date()) });
      }
      return [204];
    }
    const w = path.match(/^\/shift-preferences\/(\d+)(\/withdraw)?$/);
    const wish = w && hopes.find((x) => x.id === Number(w[1]));
    if (wish && method === 'GET' && !w[2]) return [200, wish];
    if (wish && method === 'POST' && w[2]) {
      if (wish.status !== 'PENDING') return [409, { code: 'NOT_PENDING', message: '' }];
      wish.status = 'WITHDRAWN'; return [204];
    }
    const c = path.match(/^\/shift-reschedule-requests\/(\d+)(\/withdraw)?$/);
    const target = c && changes.find((x) => x.id === Number(c[1]));
    if (target && method === 'GET' && !c[2]) return [200, target];
    if (target && method === 'POST' && c[2]) {
      if (target.status !== 'PENDING') return [409, { code: 'NOT_PENDING', message: '' }];
      target.status = 'WITHDRAWN'; return [204];
    }
    const one = path.match(/^\/shifts\/(\d+)$/);
    const shift = one && [...shifts, ...otherShifts].find((x) => x.id === Number(one[1]));
    if (method === 'GET' && shift) return [200, shift];
    if (method === 'GET' && path === '/me/attendance-records') return [200, within(records, 'target_date').map(totals)];
    if (method === 'GET' && path === '/me/attendance-correction-requests') {
      const statuses = url.searchParams.getAll('statuses').flatMap((v) => v.split(','));
      return [200, within(requests, 'target_date').filter((x) => !statuses.length || statuses.includes(x.status))];
    }
    if (method === 'POST' && path === '/me/attendance-correction-requests') {
      const input = JSON.parse(body);
      if (requests.some((x) => x.target_date === input.target_date && x.status === 'PENDING')) return [409, { code: 'PENDING_REQUEST_EXISTS', message: '' }];
      requests.push({ id: nextId++, user, ...input, submitted_at: jp(new Date()), status: 'PENDING', rejection_reason: '', attendance_record: null });
      return [201, null];
    }
    const h = path.match(/^\/attendance-records\/(\d+)\/correction-histories$/);
    if (method === 'GET' && h) return [200, histories[h[1]] ?? []];
    if (method === 'POST' && path === '/me/punches') {
      const { type } = JSON.parse(body), [need, next] = allowed[type];
      if (status !== need) return [409, { code: 'PUNCH_TYPE_NOT_ALLOWED', message: '' }];
      const punched_at = jp(new Date());
      let r = type === 'CLOCK_IN' ? records.find((x) => x.target_date === punched_at.slice(0, 10)) : records.find((x) => x.id === current);
      if (!r) r = addRecord(punched_at.slice(0, 10), []);
      current = r.id; r.punches.push({ type, punched_at }); status = next;
      return [201, { type, punched_at, attendance_status: status }];
    }
    const m = path.match(/^\/attendance-correction-requests\/(\d+)(\/withdraw)?$/);
    const found = m && requests.find((x) => x.id === Number(m[1]));
    if (found) {
      if (method === 'GET' && !m[2]) return [200, found];
      if (found.status !== 'PENDING') return [409, { code: 'NOT_PENDING', message: '' }];
      if (method === 'PUT' && !m[2]) { Object.assign(found, JSON.parse(body), { submitted_at: jp(new Date()) }); return [204]; }
      if (method === 'POST' && m[2]) { found.status = 'WITHDRAWN'; return [204]; }
    }
    return [404, { code: 'NOT_FOUND', message: '' }];
  }
  let current = null;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url ?? input, location.origin);
    if (!url.pathname.startsWith('/api/v1/')) return realFetch(input, init);
    const [code, data] = respond(init.method ?? 'GET', url, init.body);
    return new Response(code === 204 ? null : JSON.stringify(data), { status: code, headers: { 'content-type': 'application/json' } });
  };
  const note = document.createElement('p');
  note.textContent = '確認用のページです。データはすべて仮のもので、保存されません。';
  note.style.cssText = 'margin:0;padding:8px 16px;background:#fdebd3;color:#8a4a06;font-size:13px;text-align:center';
  document.body.prepend(note);
})();
