/* U-Lift i18n.js — 3 languages only: English, Bahasa Melayu, 中文.
   (Tamil intentionally skipped per prototype scope.) */
window.UL = window.UL || {};

UL.i18n = (function () {
  const DICTS = {
    en: {
      passport_title: 'Lift Passport', lift_health: 'Lift health',
      cond_good: 'This lift is running normally.', cond_watch: 'This lift needs a check soon — a fix is already planned.',
      cond_act: 'This lift needs repair within days. A fix is booked.', cond_out: 'This lift is out of service.',
      rides_checked: 'rides checked in the last 24 h', fix_booked: 'Fix booked',
      fix_booked_desc: 'Please use the other lift during that time.', last_repair: 'Last repair',
      verified_note: 'Verified by U-Lift — rides are back to normal.', not_verified: 'Awaiting verification',
      sos_title: 'Emergency — stuck in the lift?', sos_desc: 'Tap what happened. We alert the technician immediately.',
      sos_trapped: 'Trapped inside', sos_stop_drop: 'Sudden stop / drop', sos_power: 'Power out', sos_medical: 'Medical / wheelchair urgent',
      sos_people: 'People inside', sos_oku: 'Elderly / OKU resident with us', sos_send: 'SEND SOS',
      sos_sent: 'SOS sent — the technician has been alerted.', sos_enroute: 'A technician is on the way. Stay calm.',
      sos_clear: 'All clear — you are safe to exit.', sos_timer: 'Time since SOS',
      report_title: 'Report a problem', report_hint: 'Not urgent? Tell us what you noticed.',
      report_placeholder: 'e.g. the door makes a loud noise…', report_voice: 'Voice', report_send: 'Send report',
      report_thanks: 'Thank you — your report was sent to the building manager.',
      notices_title: 'Notices', notices_empty: 'No notices for your block right now.',
      stuck_alarm: 'Press the lift alarm button too. U-Lift has already alerted the technician.',
      rider_mode: 'Rider mode', rider_desc: 'Help check the lift while you ride — your phone adds comfort readings.',
      rider_on: 'Rider mode is ON — thank you!', rider_checkin: 'Log check-in ride', rider_checked: 'Ride checked ✓',
      rider_thanks: 'Thanks! Your ride helped check this lift.', trips_week: 'trips checked this week',
      comfort: 'Last ride', comfort_smooth: 'Smooth', comfort_bumpy: 'A bit bumpy', comfort_rough: 'Rough — we are watching it',
      chat_title: 'Block residents chat', chat_help: 'HELP — stair / wheelchair assistance', chat_help_sent: 'Help request sent. A neighbour or the JMB will assist you shortly.',
      chat_placeholder: 'Message your block…',
      sticker_title: 'In-car QR sticker', sticker_scan: 'Scan to open this lift’s passport', print: 'Print',
      disclaimer: 'Hackathon prototype for AI NXT 2026. Not an official U Mobile product.',
      lang_en: 'EN', lang_ms: 'BM', lang_zh: '中文'
    },
    ms: {
      passport_title: 'Pasport Lif', lift_health: 'Kesihatan lif',
      cond_good: 'Lif ini berjalan dengan normal.', cond_watch: 'Lif ini perlu diperiksa — pembaikan telah dirancang.',
      cond_act: 'Lif ini perlu dibaiki dalam beberapa hari. Pembaikan telah ditempah.', cond_out: 'Lif ini tidak berfungsi.',
      rides_checked: 'perjalanan diperiksa dalam 24 jam lalu', fix_booked: 'Pembaikan ditempah',
      fix_booked_desc: 'Sila gunakan lif lain pada masa itu.', last_repair: 'Pembaikan terakhir',
      verified_note: 'Disahkan oleh U-Lift — perjalanan kembali normal.', not_verified: 'Menunggu pengesahan',
      sos_title: 'Kecemasan — terperangkap dalam lif?', sos_desc: 'Tekan apa yang berlaku. Kami maklumkan juruteknik dengan segera.',
      sos_trapped: 'Terperangkap di dalam', sos_stop_drop: 'Berhenti / jatuh tiba-tiba', sos_power: 'Tiada elektrik', sos_medical: 'Perubatan / kerusi roda kecemasan',
      sos_people: 'Orang di dalam', sos_oku: 'Ada warga tua / OKU bersama', sos_send: 'HANTAR SOS',
      sos_sent: 'SOS dihantar — juruteknik telah dimaklumkan.', sos_enroute: 'Juruteknik sedang datang. Kekal tenang.',
      sos_clear: 'Semua selamat — anda boleh keluar.', sos_timer: 'Masa sejak SOS',
      report_title: 'Laporkan masalah', report_hint: 'Tidak kecemasan? Beritahu kami apa yang anda perasan.',
      report_placeholder: 'cth. pintu lif bunyi kuat…', report_voice: 'Suara', report_send: 'Hantar laporan',
      report_thanks: 'Terima kasih — laporan anda telah dihantar kepada pengurus bangunan.',
      notices_title: 'Notis', notices_empty: 'Tiada notis untuk blok anda sekarang.',
      stuck_alarm: 'Tekan juga butang penggera lif. U-Lift telah pun memaklumkan juruteknik.',
      rider_mode: 'Mod penunggang', rider_desc: 'Bantu periksa lif semasa anda menaikinya — telefon anda menambah bacaan keselesaan.',
      rider_on: 'Mod penunggang AKTIF — terima kasih!', rider_checkin: 'Daftar perjalanan semak-masuk', rider_checked: 'Perjalanan diperiksa ✓',
      rider_thanks: 'Terima kasih! Perjalanan anda membantu memeriksa lif ini.', trips_week: 'perjalanan diperiksa minggu ini',
      comfort: 'Perjalanan terakhir', comfort_smooth: 'Lancar', comfort_bumpy: 'Sedikit bergegar', comfort_rough: 'Bergegar — kami sedang memantau',
      chat_title: 'Perbualan penduduk blok', chat_help: 'HELP — bantuan tangga / kerusi roda', chat_help_sent: 'Permintaan bantuan dihantar. Jiran atau JMB akan membantu anda tidak lama lagi.',
      chat_placeholder: 'Mesej kepada blok anda…',
      sticker_title: 'Pelekat QR dalam lif', sticker_scan: 'Imbas untuk buka pasport lif ini', print: 'Cetak',
      disclaimer: 'Prototaip hackathon untuk AI NXT 2026. Bukan produk rasmi U Mobile.',
      lang_en: 'EN', lang_ms: 'BM', lang_zh: '中文'
    },
    zh: {
      passport_title: '电梯护照', lift_health: '电梯健康状况',
      cond_good: '这部电梯运行正常。', cond_watch: '这部电梯需要检查——维修已安排。',
      cond_act: '这部电梯几天内需要维修，已预约维修。', cond_out: '这部电梯暂停服务。',
      rides_checked: '次乘梯已在过去24小时内检查', fix_booked: '已预约维修',
      fix_booked_desc: '请在此期间使用另一部电梯。', last_repair: '上次维修',
      verified_note: '已由 U-Lift 验证——乘梯已恢复正常。', not_verified: '等待验证',
      sos_title: '紧急情况——被困在电梯里？', sos_desc: '点击发生了什么，我们会立即通知技术员。',
      sos_trapped: '被困在电梯内', sos_stop_drop: '突然停止/下坠', sos_power: '停电', sos_medical: '医疗/轮椅紧急情况',
      sos_people: '电梯内人数', sos_oku: '有老人/残障人士同行', sos_send: '发送 SOS',
      sos_sent: 'SOS 已发送——技术员已收到通知。', sos_enroute: '技术员正在赶来，请保持冷静。',
      sos_clear: '安全了——您可以离开了。', sos_timer: 'SOS 已过去时间',
      report_title: '报告问题', report_hint: '不紧急？告诉我们您注意到的情况。',
      report_placeholder: '例如：电梯门声音很大…', report_voice: '语音', report_send: '发送报告',
      report_thanks: '谢谢——您的报告已发送给物业经理。',
      notices_title: '通知', notices_empty: '您所在的楼组目前没有通知。',
      stuck_alarm: '也请按下电梯报警按钮。U-Lift 已经通知了技术员。',
      rider_mode: '乘客模式', rider_desc: '乘梯时帮助检查电梯——您的手机会补充舒适度数据。',
      rider_on: '乘客模式已开启——谢谢！', rider_checkin: '记录打卡乘梯', rider_checked: '本次乘梯已检查 ✓',
      rider_thanks: '谢谢！您的乘梯帮助检查了这部电梯。', trips_week: '次乘梯本周已检查',
      comfort: '上次乘梯', comfort_smooth: '平稳', comfort_bumpy: '略有颠簸', comfort_rough: '颠簸——我们正在关注',
      chat_title: '楼组住户聊天', chat_help: 'HELP — 楼梯/轮椅协助', chat_help_sent: '求助已发送。邻居或物业稍后会来协助您。',
      chat_placeholder: '给您的楼组发消息…',
      sticker_title: '电梯内二维码贴纸', sticker_scan: '扫码打开本电梯护照', print: '打印',
      disclaimer: 'AI NXT 2026 黑客马拉松原型，非 U Mobile 官方产品。',
      lang_en: 'EN', lang_ms: 'BM', lang_zh: '中文'
    }
  };

  let lang = localStorage.getItem('ul:lang') || 'en';
  function t(key) { return (DICTS[lang] && DICTS[lang][key]) || DICTS.en[key] || key; }
  function set(l) {
    lang = DICTS[l] ? l : 'en';
    localStorage.setItem('ul:lang', lang);
    document.dispatchEvent(new CustomEvent('lang-change', { detail: lang }));
  }
  function chips() {
    return ['en', 'ms', 'zh'].map((l) =>
      `<button class="tab ${lang === l ? 'active' : ''}" onclick="UL.i18n.set('${l}')">${l === 'en' ? 'EN' : l === 'ms' ? 'BM' : '中文'}</button>`).join('');
  }
  return { t, set, chips, get lang() { return lang; } };
})();
