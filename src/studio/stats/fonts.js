// The design presets' typefaces (themes.js), in the same form as the
// standard fonts (radar/post.js FONTS) so Studio loads and offers them the
// same way: from Google Fonts, only when something uses them.
export const STAT_FONTS = [
  { id: 'barlow', label: 'Barlow Condensed', head: '"Barlow Condensed"', body: '"Barlow Condensed"', css: 'Barlow+Condensed:wght@500;600;700;800', headWeight: 700 },
  { id: 'playfair', label: 'Playfair Display', head: '"Playfair Display"', body: '"Playfair Display"', css: 'Playfair+Display:wght@700;800;900', headWeight: 800 },
  { id: 'plex', label: 'IBM Plex Sans', head: '"IBM Plex Sans"', body: '"IBM Plex Sans"', css: 'IBM+Plex+Sans:wght@400;500;600;700', headWeight: 700 },
];

// More typefaces to choose from, for any text (same form, same loading: Google Fonts, only when used).
// headWeight: the boldest weight the face has (one-weight display faces: 400).
export const MORE_FONTS = [
  { id: 'montserrat', label: 'Montserrat', head: '"Montserrat"', body: '"Montserrat"', css: 'Montserrat:wght@400;500;600;700;800;900', headWeight: 800 },
  { id: 'poppins', label: 'Poppins', head: '"Poppins"', body: '"Poppins"', css: 'Poppins:wght@400;500;600;700;800', headWeight: 700 },
  { id: 'robotocond', label: 'Roboto Condensed', head: '"Roboto Condensed"', body: '"Roboto Condensed"', css: 'Roboto+Condensed:wght@400;500;600;700;800', headWeight: 700 },
  { id: 'rubik', label: 'Rubik', head: '"Rubik"', body: '"Rubik"', css: 'Rubik:wght@400;500;600;700;800', headWeight: 700 },
  { id: 'raleway', label: 'Raleway', head: '"Raleway"', body: '"Raleway"', css: 'Raleway:wght@400;500;600;700;800', headWeight: 800 },
  { id: 'exo2', label: 'Exo 2', head: '"Exo 2"', body: '"Exo 2"', css: 'Exo+2:wght@400;500;600;700;800', headWeight: 700 },
  { id: 'teko', label: 'Teko', head: '"Teko"', body: '"Teko"', css: 'Teko:wght@400;500;600;700', headWeight: 600 },
  { id: 'anton', label: 'Anton', head: '"Anton"', body: '"Anton"', css: 'Anton', headWeight: 400 },
  { id: 'archivoblack', label: 'Archivo Black', head: '"Archivo Black"', body: '"Archivo Black"', css: 'Archivo+Black', headWeight: 400 },
  { id: 'russo', label: 'Russo One', head: '"Russo One"', body: '"Russo One"', css: 'Russo+One', headWeight: 400 },
  { id: 'orbitron', label: 'Orbitron', head: '"Orbitron"', body: '"Orbitron"', css: 'Orbitron:wght@400;500;600;700;800;900', headWeight: 700 },
  { id: 'merriweather', label: 'Merriweather', head: '"Merriweather"', body: '"Merriweather"', css: 'Merriweather:wght@400;700;900', headWeight: 700 },
  { id: 'lora', label: 'Lora', head: '"Lora"', body: '"Lora"', css: 'Lora:wght@400;500;600;700', headWeight: 700 },
  { id: 'plexmono', label: 'IBM Plex Mono', head: '"IBM Plex Mono"', body: '"IBM Plex Mono"', css: 'IBM+Plex+Mono:wght@400;500;600', headWeight: 600 },
  { id: 'cormorant', label: 'Cormorant Garamond', head: '"Cormorant Garamond"', body: '"Cormorant Garamond"', css: 'Cormorant+Garamond:wght@400;500;600;700', headWeight: 700 },
  { id: 'marker', label: 'Permanent Marker', head: '"Permanent Marker"', body: '"Permanent Marker"', css: 'Permanent+Marker', headWeight: 400 },
];
