// Discord-inspired smooth, rounded character avatars (no sharp/pointy polygons)
const DISCORD_AVATAR_PALETTES = [
  { bg1: '#5865F2', bg2: '#4752C4', body: '#FFFFFF', shade: '#E0E3FF', eye: '#23272A', accent: '#7983F5' }, // Blurple
  { bg1: '#23A55A', bg2: '#1A7F44', body: '#FFFFFF', shade: '#D7F5E4', eye: '#1E293B', accent: '#43C97B' }, // Discord Green
  { bg1: '#F0B232', bg2: '#D99316', body: '#FFFFFF', shade: '#FEF0C7', eye: '#2B2214', accent: '#F7C95C' }, // Gold
  { bg1: '#F23F43', bg2: '#CC2B30', body: '#FFFFFF', shade: '#FFE0E1', eye: '#2B1416', accent: '#FF6B6E' }, // Coral Red
  { bg1: '#EB459E', bg2: '#C72C80', body: '#FFFFFF', shade: '#FDE2F0', eye: '#2E1424', accent: '#F472B6' }, // Fuchsia
  { bg1: '#00A8FC', bg2: '#0284C7', body: '#FFFFFF', shade: '#E0F2FE', eye: '#12263A', accent: '#38BDF8' }, // Sky Cyan
  { bg1: '#8B5CF6', bg2: '#6D28D9', body: '#FFFFFF', shade: '#EDE9FE', eye: '#1F1638', accent: '#A78BFA' }, // Violet
  { bg1: '#F97316', bg2: '#D95A0B', body: '#FFFFFF', shade: '#FFEDD5', eye: '#2C180A', accent: '#FB923C' }, // Sunset
];

type CharacterKind =
  | 'clyde'
  | 'wumpus'
  | 'astro'
  | 'bear'
  | 'frog'
  | 'ghost'
  | 'headphones'
  | 'cloud';

const CHARACTER_KINDS: CharacterKind[] = [
  'clyde',
  'wumpus',
  'astro',
  'bear',
  'frog',
  'ghost',
  'headphones',
  'cloud',
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function generateCuteAvatarDataUrl(seed?: string): string {
  const actualSeed = seed || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const h = hashSeed(actualSeed);
  const p = DISCORD_AVATAR_PALETTES[h % DISCORD_AVATAR_PALETTES.length];
  const kind = CHARACTER_KINDS[(h >> 3) % CHARACTER_KINDS.length];
  const gradId = `g${h % 9999}`;

  let art = '';

  if (kind === 'clyde') {
    // Classic Discord-style rounded mascot silhouette
    art = `
      <path d="M116 58 C108 54 100 52 92 51 L89 56 C83 55 77 55 71 56 L68 51 C60 52 52 54 44 58 C31 76 28 96 31 114 C40 121 51 125 61 127 L67 119 C63 118 59 116 56 114 C57 113 58 112 59 111 C72 117 88 117 101 111 C102 112 103 113 104 114 C101 116 97 118 93 119 L99 127 C109 125 120 121 129 114 C132 96 129 76 116 58 Z" fill="${p.body}" />
      <ellipse cx="63" cy="91" rx="9" ry="10.5" fill="${p.bg1}" />
      <ellipse cx="97" cy="91" rx="9" ry="10.5" fill="${p.bg1}" />
      <circle cx="66" cy="87" r="2.8" fill="#FFFFFF" opacity="0.85" />
      <circle cx="100" cy="87" r="2.8" fill="#FFFFFF" opacity="0.85" />
    `;
  } else if (kind === 'wumpus') {
    // Plush Wumpus-inspired rounded buddy with soft floppy ears & tiny leaf
    art = `
      <path d="M80 42 C80 30 92 24 98 28 C96 38 88 44 80 42 Z" fill="${p.shade}" />
      <rect x="26" y="72" width="22" height="34" rx="11" transform="rotate(14 37 89)" fill="${p.shade}" />
      <rect x="112" y="72" width="22" height="34" rx="11" transform="rotate(-14 123 89)" fill="${p.shade}" />
      <rect x="38" y="44" width="84" height="82" rx="38" fill="${p.body}" />
      <ellipse cx="80" cy="100" rx="22" ry="14" fill="${p.shade}" />
      <circle cx="62" cy="82" r="7" fill="${p.eye}" />
      <circle cx="98" cy="82" r="7" fill="${p.eye}" />
      <circle cx="64.5" cy="79.5" r="2.3" fill="#FFFFFF" />
      <circle cx="100.5" cy="79.5" r="2.3" fill="#FFFFFF" />
      <ellipse cx="73" cy="99" rx="3.2" ry="2.2" fill="${p.bg1}" opacity="0.7" />
      <ellipse cx="87" cy="99" rx="3.2" ry="2.2" fill="${p.bg1}" opacity="0.7" />
      <path d="M72 107 Q80 113 88 107" stroke="${p.bg1}" stroke-width="3.2" stroke-linecap="round" fill="none" />
    `;
  } else if (kind === 'astro') {
    // Smooth rounded space explorer helmet with glossy visor
    art = `
      <rect x="44" y="114" width="72" height="30" rx="15" fill="${p.shade}" />
      <circle cx="80" cy="80" r="44" fill="${p.body}" />
      <rect x="48" y="60" width="64" height="40" rx="20" fill="${p.eye}" />
      <path d="M56 69 C62 64 72 64 78 66" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity="0.45" fill="none" />
      <circle cx="66" cy="81" r="6" fill="${p.accent}" />
      <circle cx="94" cy="81" r="6" fill="${p.accent}" />
      <circle cx="68" cy="79" r="2.2" fill="#FFFFFF" />
      <circle cx="96" cy="79" r="2.2" fill="#FFFFFF" />
      <path d="M75 90 Q80 94 85 90" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" fill="none" />
    `;
  } else if (kind === 'bear') {
    // Soft plush rounded teddy silhouette
    art = `
      <circle cx="48" cy="52" r="18" fill="${p.body}" />
      <circle cx="48" cy="52" r="9.5" fill="${p.shade}" />
      <circle cx="112" cy="52" r="18" fill="${p.body}" />
      <circle cx="112" cy="52" r="9.5" fill="${p.shade}" />
      <rect x="36" y="46" width="88" height="80" rx="40" fill="${p.body}" />
      <ellipse cx="80" cy="100" rx="20" ry="15" fill="${p.shade}" />
      <circle cx="62" cy="82" r="6.5" fill="${p.eye}" />
      <circle cx="98" cy="82" r="6.5" fill="${p.eye}" />
      <circle cx="64" cy="80" r="2.2" fill="#FFFFFF" />
      <circle cx="100" cy="80" r="2.2" fill="#FFFFFF" />
      <ellipse cx="80" cy="94" rx="6.5" ry="4.8" fill="${p.bg1}" />
      <path d="M72 103 Q80 109 88 103" stroke="${p.bg1}" stroke-width="3.2" stroke-linecap="round" fill="none" />
    `;
  } else if (kind === 'frog') {
    // Chubby smooth rounded frog buddy
    art = `
      <circle cx="54" cy="54" r="18" fill="${p.body}" />
      <circle cx="106" cy="54" r="18" fill="${p.body}" />
      <rect x="32" y="54" width="96" height="72" rx="36" fill="${p.body}" />
      <circle cx="54" cy="54" r="9" fill="${p.eye}" />
      <circle cx="106" cy="54" r="9" fill="${p.eye}" />
      <circle cx="57" cy="51" r="3" fill="#FFFFFF" />
      <circle cx="109" cy="51" r="3" fill="#FFFFFF" />
      <ellipse cx="48" cy="92" rx="9" ry="5.5" fill="${p.accent}" opacity="0.45" />
      <ellipse cx="112" cy="92" rx="9" ry="5.5" fill="${p.accent}" opacity="0.45" />
      <path d="M64 93 Q80 107 96 93" stroke="${p.bg1}" stroke-width="4" stroke-linecap="round" fill="none" />
    `;
  } else if (kind === 'ghost') {
    // Friendly rounded plush boo ghost
    art = `
      <path d="M40 84 C40 50 56 36 80 36 C104 36 120 50 120 84 L120 120 C120 126 113 128 108 123 C103 118 96 118 92 123 C87 128 73 128 68 123 C64 118 57 118 52 123 C47 128 40 126 40 120 Z" fill="${p.body}" />
      <ellipse cx="64" cy="80" rx="6.5" ry="8.5" fill="${p.eye}" />
      <ellipse cx="96" cy="80" rx="6.5" ry="8.5" fill="${p.eye}" />
      <circle cx="66" cy="77" r="2.5" fill="#FFFFFF" />
      <circle cx="98" cy="77" r="2.5" fill="#FFFFFF" />
      <ellipse cx="52" cy="94" rx="7" ry="4.5" fill="${p.accent}" opacity="0.45" />
      <ellipse cx="108" cy="94" rx="7" ry="4.5" fill="${p.accent}" opacity="0.45" />
      <path d="M72 95 Q80 102 88 95" stroke="${p.bg1}" stroke-width="3.5" stroke-linecap="round" fill="none" />
    `;
  } else if (kind === 'headphones') {
    // Discord gamer buddy wearing plush rounded headphones
    art = `
      <path d="M36 82 C36 48 54 34 80 34 C106 34 124 48 124 82" stroke="${p.shade}" stroke-width="10" stroke-linecap="round" fill="none" />
      <rect x="24" y="68" width="18" height="36" rx="9" fill="${p.shade}" />
      <rect x="118" y="68" width="18" height="36" rx="9" fill="${p.shade}" />
      <circle cx="80" cy="86" r="40" fill="${p.body}" />
      <ellipse cx="65" cy="84" rx="6.5" ry="8" fill="${p.eye}" />
      <ellipse cx="95" cy="84" rx="6.5" ry="8" fill="${p.eye}" />
      <circle cx="67" cy="81" r="2.3" fill="#FFFFFF" />
      <circle cx="97" cy="81" r="2.3" fill="#FFFFFF" />
      <path d="M68 102 Q80 112 92 102" stroke="${p.bg1}" stroke-width="3.8" stroke-linecap="round" fill="none" />
    `;
  } else {
    // Cozy rounded cloud mascot
    art = `
      <circle cx="56" cy="82" r="24" fill="${p.body}" />
      <circle cx="104" cy="82" r="24" fill="${p.body}" />
      <circle cx="80" cy="66" r="28" fill="${p.body}" />
      <rect x="44" y="78" width="72" height="34" rx="17" fill="${p.body}" />
      <circle cx="65" cy="86" r="6" fill="${p.eye}" />
      <circle cx="95" cy="86" r="6" fill="${p.eye}" />
      <circle cx="67" cy="84" r="2" fill="#FFFFFF" />
      <circle cx="97" cy="84" r="2" fill="#FFFFFF" />
      <ellipse cx="54" cy="96" rx="6.5" ry="4" fill="${p.accent}" opacity="0.45" />
      <ellipse cx="106" cy="96" rx="6.5" ry="4" fill="${p.accent}" opacity="0.45" />
      <path d="M74 96 Q80 101 86 96" stroke="${p.bg1}" stroke-width="3.2" stroke-linecap="round" fill="none" />
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
    <defs>
      <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.bg1}" />
        <stop offset="100%" stop-color="${p.bg2}" />
      </linearGradient>
    </defs>
    <rect width="160" height="160" rx="80" fill="url(#${gradId})" />
    <circle cx="128" cy="30" r="36" fill="#FFFFFF" opacity="0.08" />
    <circle cx="32" cy="136" r="42" fill="#000000" opacity="0.08" />
    ${art}
  </svg>`;

  const base64 = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${base64}`;
}

export async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Image canvas not supported in this browser.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        URL.revokeObjectURL(objectUrl);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 60000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > 64000) {
          reject(new Error('Image is still too large after compression. Please choose a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Failed to process image.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read the selected image file.'));
    };
    img.src = objectUrl;
  });
}
