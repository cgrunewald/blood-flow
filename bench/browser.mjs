import { chromium } from 'playwright-core';
/** A Chromium window with hardware WebGPU. Headless Chromium only offers software WebGPU here. */
export async function launch({ headless = false, hasTouch = false, webgpu = true, args = [] } = {}) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', headless,
    env: { ...process.env, WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY ?? 'wayland-1', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}` },
    args: headless ? [] : ['--ozone-platform=wayland', ...(webgpu ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] : []), '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--no-first-run', '--window-size=1400,1000', ...args],
  });
  const page = await browser.newPage({ hasTouch, viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('console:', m.text().slice(0, 300)); });
  return { browser, page };
}
