import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { execSync } from 'child_process';

// Exact EziSALE brand logo: Royal Blue (#1F4FE0) house, white tag hole,
// 3 rows of bricks with iconic orange brick (#FF9F1C).
// Zero white background squircle container (transparent background), zero drop shadow blur,
// centered and scaled to fill ~90% of the canvas for razor-sharp taskbar rendering.
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
  <g transform="matrix(1.18 0 0 1.18 -46.08 -48.44)">
    <!-- House body in Royal Blue #1F4FE0 -->
    <path
      d="M 244 65
         C 251 58 261 58 268 65
         L 431 213
         C 436 218 438 223 438 230
         L 438 416
         C 438 438 420 456 398 456
         L 114 456
         C 92 456 74 438 74 416
         L 74 230
         C 74 223 76 218 81 213
         Z"
      fill="#1F4FE0"
    />

    <!-- Tag Hole (White circle at top under roof) -->
    <circle cx="256" cy="150" r="23" fill="#FFFFFF" />

    <!-- Bricks (3 Rows with Mortar) -->
    <!-- Row 1: Two wide white bricks -->
    <rect x="120" y="236" width="127" height="42" rx="10" ry="10" fill="#FFFFFF" />
    <rect x="265" y="236" width="127" height="42" rx="10" ry="10" fill="#FFFFFF" />

    <!-- Row 2: Half brick, Full brick, Half brick -->
    <rect x="120" y="296" width="55" height="42" rx="10" ry="10" fill="#FFFFFF" />
    <rect x="193" y="296" width="126" height="42" rx="10" ry="10" fill="#FFFFFF" />
    <rect x="337" y="296" width="55" height="42" rx="10" ry="10" fill="#FFFFFF" />

    <!-- Row 3: One white brick, One ORANGE brick #FF9F1C -->
    <rect x="120" y="356" width="127" height="42" rx="10" ry="10" fill="#FFFFFF" />
    <rect x="265" y="356" width="127" height="42" rx="10" ry="10" fill="#FF9F1C" />
  </g>
</svg>`;

async function main() {
  console.log('[Logo Builder] Writing SVG files...');
  fs.writeFileSync('public/favicon.svg', svgContent, 'utf8');
  if (fs.existsSync('dist')) {
    fs.writeFileSync('dist/favicon.svg', svgContent, 'utf8');
  }

  console.log('[Logo Builder] Rendering master 512x512 PNG via Playwright Chromium...');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setViewportSize({ width: 512, height: 512 });
  
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;">${svgContent}</body></html>`;
  await page.setContent(html);

  const png512Path = 'public/logo-512.png';
  await page.screenshot({ path: png512Path, omitBackground: true });
  await browser.close();
  console.log('[Logo Builder] Generated 512x512 master PNG');

  // Generate multi-resolution ICO & PNGs via Python Pillow
  console.log('[Logo Builder] Packaging multi-res Windows ICO and PNG assets via Pillow...');
  const pyScript = `
from PIL import Image, ImageFilter
import os, shutil

src = Image.open('public/logo-512.png').convert('RGBA')

# High-quality PNG exports for Windows Taskbar, Chromium PWA, and Web
sizes = [(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (192, 192), (256, 256), (512, 512)]
frames = {}

for w, h in sizes:
    if (w, h) == (512, 512):
        r = src.copy()
    else:
        r = src.resize((w, h), Image.Resampling.LANCZOS)
        # Snap edges and enhance contrast for small icon sizes (<= 48px) so white bricks, mortar, and orange brick pop crisply
        if w <= 48:
            r = r.filter(ImageFilter.UnsharpMask(radius=0.75, percent=115, threshold=2))
    frames[(w, h)] = r
    r.save(f'public/logo-{w}.png')

src.save('public/logo.png')

# Windows multi-resolution icon sizes:
# 16x16: Taskbar small
# 20x20: Windows 10/11 125% taskbar
# 24x24: Windows 10/11 150% taskbar
# 32x32: Standard taskbar / File Explorer
# 40x40: 125% DPI explorer
# 48x48: Standard desktop icon
# 64x64: High DPI taskbar
# 128x128: Windows Large icon
# 256x256: Windows Extra Large / Jumbo FullHD taskbar icon
ico_sizes = [(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (256, 256)]

base_ico_im = frames[(256, 256)]
other_ico_ims = [frames[s] for s in ico_sizes if s != (256, 256)]
base_ico_im.save('public/EziSALE_icon.ico', format='ICO', sizes=ico_sizes, append_images=other_ico_ims)

fav_sizes = [(16, 16), (20, 20), (24, 24), (32, 32), (48, 48), (64, 64)]
base_fav_im = frames[(64, 64)]
other_fav_ims = [frames[s] for s in fav_sizes if s != (64, 64)]
base_fav_im.save('public/favicon.ico', format='ICO', sizes=fav_sizes, append_images=other_fav_ims)

# Sync all icon assets to dist if exists
if os.path.exists('dist'):
    shutil.copyfile('public/EziSALE_icon.ico', 'dist/EziSALE_icon.ico')
    shutil.copyfile('public/favicon.ico', 'dist/favicon.ico')
    for w, _ in sizes:
        shutil.copyfile(f'public/logo-{w}.png', f'dist/logo-{w}.png')
    shutil.copyfile('public/logo.png', 'dist/logo.png')
    if os.path.exists('public/manifest.json'):
        shutil.copyfile('public/manifest.json', 'dist/manifest.json')

print('[Python Pillow] Successfully generated multi-resolution EziSALE_icon.ico, favicon.ico, and PNG assets')
`;

  fs.writeFileSync('scripts/_make_ico.py', pyScript, 'utf8');
  const pyExe = fs.existsSync('C:\\Users\\Admin\\AppData\\Local\\Programs\\Python\\Python312\\python.exe')
    ? 'C:\\Users\\Admin\\AppData\\Local\\Programs\\Python\\Python312\\python.exe'
    : 'python';
  execSync(`"${pyExe}" scripts/_make_ico.py`, { stdio: 'inherit' });
  fs.unlinkSync('scripts/_make_ico.py');

  console.log('[Logo Builder] Completed successfully!');
}

main().catch((err) => {
  console.error('[Logo Builder] Failed:', err);
  process.exit(1);
});
