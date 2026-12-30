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
  // 管理先は 2 つ。4 人目は削除済みユーザー
  const units = [unit, { id: 2, name: '仮の所属単位' }];
  const staff = [[user, unit], [others[0], unit], [others[1], units[1]], [{ id: 4, name: '仮の従業員C' }, unit]].map(([u, organization_unit], i) => ({ ...u,
    attendance_status: 'OFF_DUTY', deleted_at: i === 3 ? at(shiftDay(-3), '18:00:00') : null, organization_unit,
    username: ['dev.user', 'user-a', 'user-b', 'user-c'][i], is_master_data_manager: i === 0, is_attendance_manager: i < 2, managed_units: i === 0 ? [...units] : i === 1 ? [unit] : [] }));
  staff.push({ id: 5, name: '仮の従業員D', attendance_status: 'OFF_DUTY', deleted_at: null, organization_unit: null, username: 'user-d', is_master_data_manager: false, is_attendance_manager: false, managed_units: [] });
  const allUnits = [...units];
  const accountFields = ({ id, name, username, deleted_at, organization_unit, is_master_data_manager, is_attendance_manager, managed_units }) =>
    ({ id, name, username, deleted_at, organization_unit, is_master_data_manager, is_attendance_manager, managed_units });
  const account = (method, path, q, body) => {
    const input = body && JSON.parse(body), no = (code, status = 409) => [status, { code, message: '' }], unitById = (id) => allUnits.find((x) => x.id === id);
    if (path === '/organization-units' && method === 'GET') return [200, allUnits];
    if (path === '/organization-units' && method === 'POST') {
      if (allUnits.some((x) => x.name === input.name)) return no('ORGANIZATION_UNIT_NAME_DUPLICATED');
      const made = { id: nextId++, name: input.name }; allUnits.push(made); return [201, null];
    }
    const used = (id) => staff.some((x) => x.username === input.username && x.id !== id);
    if (path === '/users' && method === 'GET') {
      const flag = (key) => !q.has(key) || String(q.get(key)) === 'true';
      const role = (x, key) => !q.has(key) || x[key] === (q.get(key) === 'true');
      return [200, staff.filter((x) => (!x.deleted_at || (q.has('include_deleted') && flag('include_deleted'))) && x.name.includes(q.get('name') ?? '') && x.username.includes(q.get('username') ?? '')
        && (!q.has('organization_unit') || x.organization_unit?.id === Number(q.get('organization_unit'))) && role(x, 'is_master_data_manager') && role(x, 'is_attendance_manager')).map(accountFields)];
    }
    if (path === '/users' && method === 'POST') {
      if (used(null)) return no('USERNAME_DUPLICATED');
      const made = { id: nextId++, name: input.name, username: input.username, attendance_status: 'OFF_DUTY', deleted_at: null, organization_unit: null, is_master_data_manager: false, is_attendance_manager: false, managed_units: [] };
      staff.push(made); return [201, null];
    }
    const um = path.match(/^\/users\/(\d+)(?:\/(profile|roles|organization-unit|managed-units|shifts-after-today-count))?$/), who = um && staff.find((x) => x.id === Number(um[1]));
    if (!um) return null;
    if (!who) return no('NOT_FOUND', 404);
    if (method === 'GET' && !um[2]) return [200, accountFields(who)];
    if (who.deleted_at) return no('NOT_FOUND', 404);
    const later = () => allShifts().filter((x) => x.user.id === who.id && !x.deleted_at && x.work_date > today);
    if (method === 'GET') return [200, { count: later().length }];
    if (method === 'DELETE') {
      if (who.id === user.id) return no('SELF_TARGET', 403);
      for (const x of later()) x.deleted_at = jp(new Date());
      Object.assign(who, { deleted_at: jp(new Date()), managed_units: [] }); return [204];
    }
    if (um[2] === 'profile') { if (used(who.id)) return no('USERNAME_DUPLICATED'); Object.assign(who, { name: input.name, username: input.username }); return [204]; }
    if (um[2] === 'roles') { if (who.id === user.id) return no('SELF_TARGET', 403); Object.assign(who, input); if (!who.is_attendance_manager) who.managed_units = []; return [204]; }
    if (um[2] === 'organization-unit') { who.organization_unit = unitById(input.organization_unit); return [204]; }
    if (!who.is_attendance_manager) return no('NOT_ATTENDANCE_MANAGER');
    who.managed_units = input.organization_units.map(unitById); return [204];
  };
  const day = (d, inAt, outAt) => [{ type: 'CLOCK_IN', punched_at: at(d, inAt) }, { type: 'CLOCK_OUT', punched_at: at(d, outAt) }];
  const otherRecords = [
    { id: 950, user: others[0], target_date: shiftDay(-2), punches: day(shiftDay(-2), '09:57:10', '19:02:30') },
    { id: 951, user: others[1], target_date: shiftDay(-3), punches: [] },
  ];
  const managedOf = (id, u, n, inAt, outAt, status = 'PENDING', rejection_reason = '') => ({ id, user: { id: u.id, name: u.name }, target_date: shiftDay(n),
    corrected_punches: day(shiftDay(n), inAt, outAt), request_reason: '仮の申請', submitted_at: at(shiftDay(-1), '13:00:0' + (id - 900)), status, rejection_reason, attendance_record: null });
  const managedRequest = managedOf(902, others[0], -2, '09:57:10', '19:30:00');
  const managedRequests = [managedRequest, managedOf(903, others[1], -3, '10:00:00', '15:00:00'), managedOf(904, staff[3], -5, '09:00:00', '18:00:00'),
    managedOf(905, others[0], -5, '10:00:00', '18:00:00', 'REJECTED', '仮の却下理由')];
  // 仮の従業員B の申請は他のシフトと重複し、仮の従業員C のシフトは削除済み
  otherShifts.push({ id: 910, user: { id: 4, name: '仮の従業員C' }, work_date: shiftDay(2), start_time: '09:00', end_time: '18:00', status: 'PUBLISHED',
    deleted_at: at(shiftDay(-3), '18:00:00'), is_worked: false, is_in_progress: false });
  const allShifts = () => [...shifts, ...otherShifts];
  const managedChange = (id, who, n, to, start, end, status = 'PENDING', rejection_reason = '') => ({ id, shift: otherShifts.find((x) => x.user.id === who && x.work_date === shiftDay(n)).id,
    new_work_date: shiftDay(to), new_start_time: start, new_end_time: end, request_reason: '仮の申請', submitted_at: at(shiftDay(-1), '15:00:0' + (id - 920)), status, rejection_reason, shift_change_history: null });
  changes.push(managedChange(921, 2, 3, 2, '10:00', '19:00'), managedChange(922, 3, 5, 1, '20:00', '23:00'), managedChange(923, 4, 2, 3, '09:00', '18:00'),
    managedChange(924, 2, 4, 4, '13:00', '22:00', 'REJECTED', '仮の却下理由'));
  const ownerOf = (x) => allShifts().find((y) => y.id === x.shift).user.id;
  const beforeDay = (x) => x.shift_change_history?.previous_work_date ?? allShifts().find((y) => y.id === x.shift).work_date;
  const range = (d, a, b) => [Date.parse(at(d, a + ':00')), Date.parse(at(d, b + ':00')) + (b < a ? 86400e3 : 0)];
  const overlapsOf = (x) => { const [a, b] = range(x.new_work_date, x.new_start_time, x.new_end_time);
    return allShifts().filter((y) => { const [c, d] = range(y.work_date, y.start_time, y.end_time); return y.id !== x.shift && y.user.id === ownerOf(x) && !y.deleted_at && a < d && c < b; }); };
  // 仮の従業員B の希望は他のシフトと重複し、仮の従業員C は削除済み
  const c4 = { id: 4, name: '仮の従業員C' };
  hopes.push(hope(931, hopeDay(1), '10:00', '19:00', 'PENDING', { user: others[0] }), hope(932, shiftDay(1), '20:00', '23:00', 'PENDING', { user: others[1] }),
    hope(933, hopeDay(2), '09:00', '18:00', 'PENDING', { user: c4 }), hope(934, hopeDay(3), '09:00', '18:00', 'REJECTED', { user: others[0], rejection_reason: '仮の却下理由' }));
  otherShifts.push({ id: 911, user: others[0], work_date: shiftDay(1), start_time: '06:00', end_time: '09:00', status: 'DRAFT', deleted_at: null, is_worked: false, is_in_progress: false });
  const copied = periods.map((x) => ({ ...x, id: x.id + 10, organization_unit: units[1] })), addedPeriods = [];
  const managedPeriods = () => [...periods, ...copied, ...addedPeriods];
  const live = (x) => ({ ...x, is_worked: range(x.work_date, x.start_time, x.end_time)[1] < Date.now(),
    is_in_progress: range(x.work_date, x.start_time, x.end_time)[0] <= Date.now() && Date.now() <= range(x.work_date, x.start_time, x.end_time)[1] });
  const shiftError = (userId, input, self) => {
    if (input.work_date < today) return 'WORK_DATE_IN_PAST';
    if (!managedPeriods().some((p) => p.organization_unit.id === unitOf(userId) && p.target_start_date <= input.work_date && input.work_date <= p.target_end_date)) return 'OUTSIDE_SHIFT_PREFERENCE_PERIOD';
    const [a, b] = range(input.work_date, input.start_time, input.end_time);
    return allShifts().some((y) => { const [c, d] = range(y.work_date, y.start_time, y.end_time); return y.id !== self && y.user.id === userId && !y.deleted_at && a < d && c < b; }) ? 'SHIFT_OVERLAPPING' : null;
  };
  const allRequests = () => [...requests, ...managedRequests];
  const allRecords = () => [...records, ...otherRecords];
  const unitOf = (id) => staff.find((x) => x.id === id).organization_unit?.id;
  const isDeleted = (id) => staff.find((x) => x.id === id).deleted_at !== null;
  const compare = (x) => {
    const min = (d) => Math.floor(Date.parse(d) / 60000);
    const own = [...shifts, ...otherShifts].filter((y) => y.user.id === x.user.id && y.work_date === x.target_date);
    const works = x.corrected_punches.flatMap((p, k) => p.type === 'CLOCK_IN' ? [[p.punched_at, x.corrected_punches.slice(k).find((q) => q.type === 'CLOCK_OUT').punched_at]] : []);
    return { contradicts_shift: own.length === 0 && works.length > 0, differences: own.flatMap((y) => works.map(([clock_in_at, clock_out_at]) => ({ shift: y.id, clock_in_at, clock_out_at,
      start_difference_minutes: min(clock_in_at) - min(at(y.work_date, y.start_time + ':00')),
      end_difference_minutes: min(clock_out_at) - min(at(y.work_date, y.end_time + ':00')) - (y.end_time < y.start_time ? 1440 : 0) }))) };
  };
  // 期間の判定と集計。1 日のシフトと勤務は 1 つずつの場合だけを正しく扱う
  const summarize = (who, from, to) => {
    const inside = (d) => d >= from && d <= to, ms = (x) => Date.parse(x);
    const recs = allRecords().filter((x) => x.user.id === who.id).map(totals), over = (x) => Math.max(0, x.work_minutes - 480);
    const plans = allShifts().filter((x) => x.user.id === who.id && !x.deleted_at && x.status === 'PUBLISHED' && inside(x.work_date));
    const dates = [...new Set([...recs.map((x) => x.target_date).filter(inside), ...plans.map((x) => x.work_date)])].sort();
    const days = dates.map((d) => {
      const rec = recs.find((x) => x.target_date === d), plan = plans.find((x) => x.work_date === d);
      const first = rec?.punches.find((x) => x.type === 'CLOCK_IN'), last = rec?.punches.findLast((x) => x.type === 'CLOCK_OUT');
      const [a, b] = plan ? range(d, plan.start_time, plan.end_time) : [0, 0];
      return { target_date: d, late_count: Number(Boolean(plan && first && ms(first.punched_at) > a)), early_leave_count: Number(Boolean(plan && last && ms(last.punched_at) < b)),
        absence_count: Number(Boolean(plan && !first && b < Date.now())), has_missing_punch: Boolean(rec?.punches.length && !last) };
    });
    const sum = (rows, f) => rows.reduce((n, x) => n + f(x), 0), own = recs.filter((x) => inside(x.target_date));
    // 36協定の警告を表示できるよう、仮の従業員A の当月の残業時間には 40 時間を足す
    const month = sum(recs.filter((x) => x.target_date.slice(0, 7) === today.slice(0, 7)), over) + (who.id === 2 ? 2400 : 0);
    return { user: { id: who.id, name: who.name }, work_minutes: sum(own, (x) => x.work_minutes), overtime_minutes: sum(own, over), late_count: sum(days, (x) => x.late_count),
      early_leave_count: sum(days, (x) => x.early_leave_count), absence_count: sum(days, (x) => x.absence_count), current_month_overtime_minutes: month,
      overtime_warning: month >= 2700 ? 'EXCEEDED' : month >= 2160 ? 'CAUTION' : null, days };
  };
  const notifications = [
    ['シフト日時変更申請が却下されました。理由：仮の却下理由', -1, '18:00:00', 'SHIFT_RESCHEDULE_REQUEST', 2],
    ['シフト希望が却下されました。理由：仮の却下理由', -1, '17:00:00', 'SHIFT_PREFERENCE', 4],
    ['公開済みのシフトが変更されました。', -1, '16:00:00', 'SHIFT', shiftOn(3)],
    ['公開済みのシフトが変更されました。', -1, '14:00:00', 'SHIFT', deleted.id],
    ['仮の従業員Aさんが勤怠修正申請を送信しました。', -1, '13:00:00', 'ATTENDANCE_CORRECTION_REQUEST', managedRequest.id],
    ['仮の従業員Aさんがシフト日時変更申請を送信しました。', -1, '12:00:00', 'SHIFT_RESCHEDULE_REQUEST', 921],
    ['仮の従業員Aさんがシフト希望を送信しました。', -1, '11:00:00', 'SHIFT_PREFERENCE', 931],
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
    if (method === 'GET' && path === '/me/shifts') return [200, within(shifts, 'work_date').filter((x) => !x.deleted_at && x.status === 'PUBLISHED')];
    if (method === 'GET' && path === '/me/organization-unit/shift-preference-periods') return [200, periods];
    if (method === 'GET' && path === '/me/organization-unit/shifts') return [200, within(allShifts().filter((x) => !x.deleted_at && x.status === 'PUBLISHED'), 'work_date')];
    if (method === 'GET' && path === '/me/shift-reschedule-requests') {
      const statuses = url.searchParams.getAll('statuses');
      return [200, changes.filter((x) => ownerOf(x) === user.id && beforeDay(x) >= from && beforeDay(x) <= to && (!statuses.length || statuses.includes(x.status)))];
    }
    if (method === 'POST' && path === '/me/shift-reschedule-requests') {
      const input = JSON.parse(body);
      if (changes.some((x) => x.shift === input.shift && x.status === 'PENDING')) return [409, { code: 'PENDING_REQUEST_EXISTS', message: '' }];
      changes.push({ id: nextId++, ...input, submitted_at: jp(new Date()), status: 'PENDING', rejection_reason: '', shift_change_history: null });
      return [201, null];
    }
    if (method === 'GET' && path === '/me/notifications') return [200, notifications];
    if (method === 'GET' && path === '/shifts/901') return [200, deleted];
    if (method === 'GET' && path === '/managed/organization-units') return [200, staff[0].managed_units];
    const master = account(method, path, url.searchParams, body);
    if (master) return master;
    if (path.startsWith('/managed/') && method === 'GET') {
      const q = url.searchParams, ids = q.getAll('users').map(Number), one = Number(q.get('organization_unit'));
      const managed = (id) => staff[0].managed_units.some((x) => x.id === unitOf(id)) && (!ids.length || ids.includes(id)) && (!one || unitOf(id) === one) && (q.get('include_deleted') === 'true' || !isDeleted(id));
      if (path === '/managed/users') return [200, staff.filter((x) => managed(x.id)).map(({ id, name, attendance_status, deleted_at, organization_unit }) => ({ id, name, attendance_status, deleted_at, organization_unit }))];
      if (path === '/managed/attendance-records') return [200, within(allRecords(), 'target_date').filter((x) => managed(x.user.id)).map(totals)];
      if (path === '/managed/attendance-summaries') return [200, staff.filter((x) => managed(x.id)).map((x) => summarize(x, from, to))];
      if (path === '/managed/shift-preference-periods') return [200, managedPeriods().filter((x) => !one || x.organization_unit.id === one)];
      if (path === '/managed/shifts') return [200, within(allShifts(), 'work_date').filter((x) => !x.deleted_at && managed(x.user.id) && (!q.get('status') || x.status === q.get('status'))).map(live)];
      if (path === '/managed/shift-preferences') {
        const statuses = q.getAll('statuses');
        return [200, within(hopes, 'preferred_date').filter((x) => x.status !== 'DRAFT' && managed(x.user.id) && (statuses.length ? statuses.includes(x.status) : x.status !== 'WITHDRAWN'))];
      }
      if (path === '/managed/shift-reschedule-requests') {
        const statuses = q.getAll('statuses');
        return [200, changes.filter((x) => managed(ownerOf(x)) && beforeDay(x) >= from && beforeDay(x) <= to && (statuses.length ? statuses.includes(x.status) : x.status !== 'WITHDRAWN'))];
      }
      if (path === '/managed/attendance-correction-requests') {
        const statuses = q.getAll('statuses');
        return [200, within(allRequests(), 'target_date').filter((x) => managed(x.user.id) && (statuses.length ? statuses.includes(x.status) : x.status !== 'WITHDRAWN'))];
      }
    }
    const pm = path.match(/^\/managed\/users\/(\d+)\/attendance-records\/(\d{4}-\d\d-\d\d)$/);
    const who = pm && staff.find((x) => x.id === Number(pm[1]));
    if (who && method === 'PUT') {
      const input = JSON.parse(body), person = { id: who.id, name: who.name };
      let rec = allRecords().find((x) => x.user.id === who.id && x.target_date === pm[2]);
      if (!rec) { rec = { id: nextId++, user: person, target_date: pm[2], punches: [] }; (who.id === user.id ? records : otherRecords).push(rec); }
      (histories[rec.id] ??= []).unshift({ id: nextId++, attendance_record: rec.id, target_user: person, corrector: user, corrected_at: jp(new Date()),
        correction_reason: input.correction_reason, request: null, replaced_punches: rec.punches });
      rec.punches = input.punches; return [204];
    }
    const dm = path.match(/^\/attendance-correction-requests\/(\d+)\/(approve|reject|shift-comparison)$/);
    const decided = dm && allRequests().find((x) => x.id === Number(dm[1]));
    if (decided && dm[2] === 'shift-comparison') return [200, compare(decided)];
    if (decided && method === 'POST') {
      if (decided.status !== 'PENDING') return [409, { code: 'NOT_PENDING', message: '' }];
      if (dm[2] === 'reject') { Object.assign(decided, { status: 'REJECTED', rejection_reason: JSON.parse(body).rejection_reason }); return [204]; }
      let rec = allRecords().find((x) => x.user.id === decided.user.id && x.target_date === decided.target_date);
      if (!rec) { rec = { id: nextId++, user: decided.user, target_date: decided.target_date, punches: [] }; (decided.user.id === user.id ? records : otherRecords).push(rec); }
      (histories[rec.id] ??= []).push({ id: nextId++, attendance_record: rec.id, target_user: decided.user, corrector: user, corrected_at: jp(new Date()),
        correction_reason: decided.request_reason, request: decided.id, replaced_punches: rec.punches });
      rec.punches = decided.corrected_punches; Object.assign(decided, { status: 'APPROVED', attendance_record: rec.id }); return [204];
    }
    const mr = path.match(/^\/attendance-correction-requests\/(\d+)$/);
    const mine = mr && managedRequests.find((x) => x.id === Number(mr[1]));
    if (method === 'GET' && mine) return [200, mine];
    const rec = path.match(/^\/attendance-records\/(\d+)$/);
    const record = rec && records.find((x) => x.id === Number(rec[1]));
    if (method === 'GET' && record) return [200, totals(record)];
    if (method === 'GET' && path === '/me/shift-preferences') return [200, within(hopes.filter((x) => x.user.id === user.id), 'preferred_date')];
    if (method === 'POST' && path === '/me/shift-preferences') {
      const input = JSON.parse(body);
      const active = (d) => hopes.find((x) => x.user.id === user.id && x.preferred_date === d && x.status !== 'WITHDRAWN');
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
    const hm = path.match(/^\/shift-preferences\/(\d+)\/(approve|reject)$/);
    const asked = hm && hopes.find((x) => x.id === Number(hm[1]));
    if (asked && method === 'POST') {
      const no = (code) => [409, { code, message: '' }];
      if (asked.status !== 'PENDING') return no('NOT_PENDING');
      if (hm[2] === 'reject') { Object.assign(asked, { status: 'REJECTED', rejection_reason: JSON.parse(body).rejection_reason }); return [204]; }
      if (isDeleted(asked.user.id)) return no('USER_DELETED');
      if (asked.preferred_date < today) return no('WORK_DATE_IN_PAST');
      const [a, b] = range(asked.preferred_date, asked.preferred_start_time, asked.preferred_end_time);
      if (allShifts().some((y) => { const [c, d] = range(y.work_date, y.start_time, y.end_time); return y.user.id === asked.user.id && !y.deleted_at && a < d && c < b; })) return no('SHIFT_OVERLAPPING');
      const made = { id: nextId++, user: asked.user, work_date: asked.preferred_date, start_time: asked.preferred_start_time, end_time: asked.preferred_end_time, status: 'PUBLISHED', deleted_at: null, is_worked: false, is_in_progress: false };
      (asked.user.id === user.id ? shifts : otherShifts).push(made); Object.assign(asked, { status: 'APPROVED', shift: made.id }); return [204];
    }
    const w = path.match(/^\/shift-preferences\/(\d+)(\/withdraw)?$/);
    const wish = w && hopes.find((x) => x.id === Number(w[1]));
    if (wish && method === 'GET' && !w[2]) return [200, wish];
    if (wish && method === 'POST' && w[2]) {
      if (wish.status !== 'PENDING') return [409, { code: 'NOT_PENDING', message: '' }];
      wish.status = 'WITHDRAWN'; return [204];
    }
    const cm = path.match(/^\/shift-reschedule-requests\/(\d+)\/(approve|reject|overlapping-shifts)$/);
    const moved = cm && changes.find((x) => x.id === Number(cm[1]));
    if (moved && cm[2] === 'overlapping-shifts') return [200, overlapsOf(moved)];
    if (moved && method === 'POST') {
      const no = (code) => [409, { code, message: '' }], sh = allShifts().find((y) => y.id === moved.shift);
      if (moved.status !== 'PENDING') return no('NOT_PENDING');
      if (cm[2] === 'reject') { Object.assign(moved, { status: 'REJECTED', rejection_reason: JSON.parse(body).rejection_reason }); return [204]; }
      if (sh.deleted_at) return no('SHIFT_DELETED');
      if (overlapsOf(moved).length) return no('SHIFT_OVERLAPPING');
      Object.assign(moved, { status: 'APPROVED', shift_change_history: { previous_work_date: sh.work_date, previous_start_time: sh.start_time, previous_end_time: sh.end_time } });
      Object.assign(sh, { work_date: moved.new_work_date, start_time: moved.new_start_time, end_time: moved.new_end_time }); return [204];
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
    if (method === 'GET' && shift) return [200, live(shift)];
    const deny = (code) => [409, { code, message: '' }];
    if (method === 'POST' && path === '/managed/shifts') {
      const input = JSON.parse(body), who = staff.find((x) => x.id === input.user), bad = shiftError(input.user, input, null);
      if (bad) return deny(bad);
      const made = { ...input, id: nextId++, user: { id: who.id, name: who.name }, status: 'DRAFT', deleted_at: null };
      (who.id === user.id ? shifts : otherShifts).push(made); return [201, live(made)];
    }
    if (shift && method === 'PUT') {
      const input = JSON.parse(body), bad = live(shift).is_worked ? 'SHIFT_WORKED' : shiftError(shift.user.id, input, shift.id);
      if (bad) return deny(bad);
      Object.assign(shift, input); return [204];
    }
    if (shift && method === 'DELETE') {
      if (live(shift).is_worked) return deny('SHIFT_WORKED');
      if (live(shift).is_in_progress) return deny('SHIFT_IN_PROGRESS');
      shift.deleted_at = jp(new Date()); return [204];
    }
    if (method === 'POST' && path === '/managed/shift-preference-periods') {
      const input = JSON.parse(body);
      if (managedPeriods().some((p) => p.organization_unit.id === input.organization_unit && p.target_start_date <= input.target_end_date && input.target_start_date <= p.target_end_date)) return deny('SHIFT_PREFERENCE_PERIOD_OVERLAPPING');
      const made = { ...input, id: nextId++, organization_unit: allUnits.find((x) => x.id === input.organization_unit), is_accepting: Date.parse(input.acceptance_start_at) <= Date.now() && Date.now() <= Date.parse(input.acceptance_end_at) };
      addedPeriods.push(made); return [201, made];
    }
    const pub = path.match(/^\/shift-preference-periods\/(\d+)\/publish-shifts$/), aim = pub && managedPeriods().find((x) => x.id === Number(pub[1]));
    if (aim && method === 'POST') {
      const drafts = allShifts().filter((x) => x.status === 'DRAFT' && !x.deleted_at && unitOf(x.user.id) === aim.organization_unit.id && aim.target_start_date <= x.work_date && x.work_date <= aim.target_end_date);
      if (!drafts.length) return deny('NO_DRAFT_SHIFTS');
      for (const x of drafts) x.status = 'PUBLISHED';
      return [204];
    }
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
