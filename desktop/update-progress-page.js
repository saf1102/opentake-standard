'use strict';
const one = (selector) => document.querySelector(selector);
const names = ['下载', '校验', '准备', '安装'];
const fills = names.map((label, i) => {
  const track = document.createElement('div'),
    fill = document.createElement('div'),
    caption = document.createElement('span');
  track.className = 'up-track' + (i === 3 ? ' active' : '');
  fill.className = 'up-fill';
  track.append(fill);
  caption.textContent = label + (i < 3 ? ' ✓' : '');
  caption.className = i < 3 ? 'done' : 'active';
  one('.up-bars').append(track);
  one('.up-labels').append(caption);
  return fill;
});
function paintInstallation(m) {
  if (!m) return;
  document.documentElement.dataset.uiTheme = m.theme;
  one('h3').textContent = (m.error ? '没有更新到 ' : '正在安装 ') + m.version;
  one('header small').textContent = m.error ? '工程和设置都没动' : '装好后自动打开新版';
  const phases = {
    backup: '备份旧版',
    replace: '替换旧版',
    health: '启动新版并自检',
    restore: '正在回到旧版',
  };
  one('main').classList.toggle('up-native-failure', Boolean(m.error));
  one('.up-now b').textContent = m.error
    ? '安装这一步出错'
    : m.restoring
      ? '正在回到旧版'
      : phases[m.phase] || phases.backup;
  one('.up-now span').textContent = m.elapsed;
  one('.up-sub').textContent =
    m.error ||
    (m.overdue
      ? '比平常久一些，仍在进行'
      : ['replace', 'health'].includes(m.phase)
        ? '旧版已备份，新版起不来会自动换回'
        : '正在准备旧版备份');
  one('.up-bars').style.gridTemplateColumns = m.weights.map((n) => n + 'fr').join(' ');
  one('.up-labels').style.gridTemplateColumns = m.weights.map((n) => 'minmax(29px,' + n + 'fr)').join(' ');
  fills[3].style.width = m.fraction * 100 + '%';
  one('.up-foot').hidden = !m.canOpen;
  one('button').textContent = '打开 ' + (m.old || '旧版');
}
window.paintInstallation = paintInstallation;
if (window.installProgress) {
  async function poll() {
    try {
      paintInstallation(await window.installProgress.state());
      window.progressPageReady = true;
    } finally {
      setTimeout(poll, 300);
    }
  }
  void poll();
  one('button').onclick = () =>
    window.installProgress.openOld().catch((e) => {
      one('.up-sub').textContent = e.message;
    });
}
