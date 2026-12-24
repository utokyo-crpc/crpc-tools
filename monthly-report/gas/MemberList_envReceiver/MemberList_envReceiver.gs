// 端末の点検結果を集計する試験用の処理。Webアプリの入口は設けない。
// verifiedEmail は認証したアカウントからサーバー側で取得する。送信本文から渡さない。
// 書くのは COLUMNS の列だけ。人が選ぶ列と確認日は書かない。
// - 値は Master タブのその列の選択肢にあるものだけを受け付ける。無い値はその列を書かずに skipped で返す
// - email_g が一意に一致し、氏名にも矛盾がないときだけ反映する
// - 端末ごとの最新の値をスクリプト プロパティに持ち、同じアカウントの端末を合わせてから書く（合わせ方は mergeDevices の上）
// - 合わせた値が「未確認」・空なら書かない。「Claude Code（種別未確認）」「接続あり（経路未確認）」は、セルに値があれば上書きしない

var TAB = 'メンバー';
var MASTER = 'Master';
var NAME_COLUMN = '氏名';
var UNKNOWN = '未確認';
// 書く列と、その選択肢がある Master タブの見出し（null は形で確かめる）
var COLUMNS = {
  'OS': 'OS',
  '主な入口': '主な入口',
  'ClaudeCode導入': '済・未',
  'Google接続': 'Google接続',
  'Box接続': 'Box接続',
  'crpc-tools導入': '済・未',
  'Orca導入': '済・未',
  '月次報告_直近提出月': null
};
var MONTH_RE = /^\d{4}\/(0[1-9]|1[0-2])$/;
var HOST_RE = /^[A-Za-z0-9-]{1,40}$/;
var WEAK = ['Claude Code（種別未確認）', '接続あり（経路未確認）'];
var DEVICE_TTL_DAYS = 120; // これより前に点検した端末は合わせない（使わなくなった端末）
var RANK = {
  'Google接続': ['自前MCP', '組織コネクタ', '接続あり（経路未確認）', '無'],
  'Box接続': ['box（claude-toolkit）', '旧Box CLI', '組織コネクタ', '接続あり（経路未確認）', '無']
};

function receive_(e, verifiedEmail) {
  var email = typeof verifiedEmail === 'string' ? verifiedEmail.trim().toLowerCase() : '';
  if (!email) return json_({ ok: false, error: '利用者を確認できない' });
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ ok: false, error: '本文が JSON でない' });
  }
  var r = (body && body.report) || {};
  var name = String(r.name || '').replace(/[\s　]/g, '');
  if (r.schema !== 1 || r.org !== 'crpc' || !name || !HOST_RE.test(String(r.host || '')) || !r.values || typeof r.values !== 'object' || isNaN(Date.parse(r.checkedAt))) {
    return json_({ ok: false, error: '点検の形が違う' });
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return json_(write_(email, name, String(r.host), r));
  } finally {
    lock.releaseLock();
  }
}

function write_(email, name, host, r) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var choices = masterChoices_(ss.getSheetByName(MASTER));
  var sheet = ss.getSheetByName(TAB);
  var data = sheet.getDataRange().getValues();
  var shown = sheet.getDataRange().getDisplayValues();
  var head = data[0].map(String);
  var nameIdx = head.indexOf(NAME_COLUMN);
  var emailIdx = head.indexOf('email_g');
  var invalid = { ok: false, error: '更新先を確認できない' };
  if (emailIdx < 0 || nameIdx < 0 || head.lastIndexOf('email_g') !== emailIdx) return invalid;
  var row = -1;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][emailIdx]).trim().toLowerCase() !== email) continue;
    if (row >= 0) return invalid;
    row = i;
  }
  if (row < 0 || String(data[row][nameIdx]).replace(/[\s　]/g, '') !== name) return invalid;

  // この端末の値のうち、選択肢にあるものだけを残す
  var skipped = [];
  var values = {};
  Object.keys(COLUMNS).forEach(function (col) {
    var v = r.values[col];
    if (v === undefined || v === null || v === '') return;
    if (!valid_(col, v, choices)) { skipped.push(col); return; }
    values[col] = v;
  });

  // 端末ごとの最新を持ち、同じアカウントの端末を合わせる
  var props = PropertiesService.getScriptProperties();
  var key = 'dev\t' + email + '\t' + host;
  var prev = JSON.parse(props.getProperty(key) || 'null');
  if (!prev || String(prev.checkedAt) <= String(r.checkedAt)) {
    props.setProperty(key, JSON.stringify({ checkedAt: r.checkedAt, values: values }));
  }
  var limit = new Date(Date.now() - DEVICE_TTL_DAYS * 86400000).toISOString();
  var all = props.getProperties();
  var devs = Object.keys(all).filter(function (k) { return k.indexOf('dev\t' + email + '\t') === 0; })
    .map(function (k) { return JSON.parse(all[k]); })
    .filter(function (d) { return String(d.checkedAt) >= limit; });
  var merged = mergeDevices_(devs);

  var written = [];
  Object.keys(COLUMNS).forEach(function (col) {
    var c = head.indexOf(col);
    if (c < 0) return;
    var v = merged[col];
    if (v === undefined || v === null || v === '' || v === UNKNOWN) return;
    var cur = shown[row][c];
    if (WEAK.indexOf(v) >= 0 && cur !== '' && cur !== UNKNOWN) return;
    if (cur === v) return;
    var cell = sheet.getRange(row + 1, c + 1);
    if (col === '月次報告_直近提出月') {
      // 年月は文字のまま書く（日付に読み替えられないように）。セルが日付ならその月の1日の日付で書く
      var p = v.split('/');
      cell.setValue(data[row][c] instanceof Date ? new Date(Number(p[0]), Number(p[1]) - 1, 1) : "'" + v);
    } else {
      cell.setValue(v);
    }
    written.push(col);
  });
  return { ok: true, written: written, skipped: skipped };
}

// Master タブの見出しごとの選択肢
function masterChoices_(master) {
  var v = master.getDataRange().getDisplayValues();
  var out = {};
  for (var c = 0; c < v[0].length; c++) {
    var list = [];
    for (var i = 1; i < v.length; i++) if (v[i][c] !== '') list.push(v[i][c]);
    out[v[0][c]] = list;
  }
  return out;
}

function valid_(col, v, choices) {
  if (typeof v !== 'string') return false;
  var m = COLUMNS[col];
  if (m === null) return MONTH_RE.test(v);
  return (choices[m] || []).indexOf(v) >= 0;
}

// 同じアカウントの端末を合わせる
// OS：端末の OS を合わせる（Mac と Windows の両方なら「Mac・Windows」）
// 導入の列：どれかの端末で「済」なら済、すべて「未」なら未、それ以外は未確認
// 主な入口：「未確認」「Claude Code（種別未確認）」でない値のうち、最も新しく点検した端末のもの。無ければ種別未確認、それも無ければ未確認
// Google接続・Box接続：RANK の順で最も上の値。無ければ未確認
// 月次報告_直近提出月：最も新しい月
function mergeDevices_(devs) {
  devs = devs.slice().sort(function (a, b) { return String(b.checkedAt).localeCompare(String(a.checkedAt)); });
  var vals = function (k) { return devs.map(function (d) { return (d.values || {})[k]; }).filter(function (v) { return v !== undefined && v !== null; }); };
  var out = {};
  Object.keys(COLUMNS).forEach(function (col) {
    var v = vals(col);
    if (col === 'OS') {
      if (v.indexOf('Mac・Windows') >= 0) { out[col] = 'Mac・Windows'; return; }
      var os = ['Mac', 'Windows'].filter(function (x) { return v.indexOf(x) >= 0; });
      out[col] = os.length ? os.join('・') : UNKNOWN;
    } else if (/導入$/.test(col)) {
      out[col] = v.indexOf('済') >= 0 ? '済' : (v.length && v.every(function (x) { return x === '未'; }) ? '未' : UNKNOWN);
    } else if (col === '主な入口') {
      var sure = v.filter(function (x) { return x !== UNKNOWN && x !== 'Claude Code（種別未確認）'; });
      out[col] = sure.length ? sure[0] : (v.indexOf('Claude Code（種別未確認）') >= 0 ? 'Claude Code（種別未確認）' : UNKNOWN);
    } else if (RANK[col]) {
      var hit = RANK[col].filter(function (x) { return v.indexOf(x) >= 0; });
      out[col] = hit.length ? hit[0] : UNKNOWN;
    } else if (col === '月次報告_直近提出月') {
      var ms = v.filter(function (x) { return MONTH_RE.test(x); }).sort();
      out[col] = ms.length ? ms[ms.length - 1] : null;
    }
  });
  return out;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
