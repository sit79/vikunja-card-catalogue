// Shows on a real phone which heights it reports: `npm run look -- --serve-lan --measure` puts this into the page.
// Never part of the app. A tap on the panel moves it out of the way, to the other end of the screen.
{
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;width:0'
  const panel = document.createElement('pre')
  panel.style.cssText = 'position:fixed;left:8px;top:30%;z-index:99999;margin:0;padding:6px 8px;background:#000c;color:#fff;font:12px/1.35 ui-monospace,monospace'
  panel.addEventListener('click', () => { panel.style.top = panel.style.top === '30%' ? '65%' : '30%' })
  document.body.append(probe, panel)

  const height = (css) => {
    probe.style.height = css
    return Math.round(probe.getBoundingClientRect().height * 10) / 10
  }
  const bottom = (selector) => {
    const element = document.querySelector(selector)
    return element ? Math.round(element.getBoundingClientRect().bottom * 10) / 10 : '–'
  }
  // The first values stay, as iOS reports others once the keyboard has been open.
  let first
  const show = () => {
    const now = {
      screen: screen.height,
      innerHeight,
      visible: `${Math.round(visualViewport.height)} from ${Math.round(visualViewport.offsetTop)}`,
      '100dvh': height('100dvh'),
      '100svh': height('100svh'),
      '100lvh': height('100lvh'),
      'safe top': height('env(safe-area-inset-top)'),
      'safe bottom': height('env(safe-area-inset-bottom)'),
      'page ends': bottom('.page'),
      'bar ends': bottom('.bottom-bar'),
      'home screen': matchMedia('(display-mode: standalone)').matches,
    }
    first ??= now
    panel.textContent = Object.entries(now)
      .map(([name, value]) => `${name.padEnd(12)}${value}${first[name] === value ? '' : `  (first ${first[name]})`}`)
      .join('\n')
  }
  show()
  setInterval(show, 500)
}
