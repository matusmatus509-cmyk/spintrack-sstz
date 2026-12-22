import { jsPDF } from 'jspdf';
import type { PlayerCardData } from './playerCard.ts';

export interface PdfFonts {
  regular: string; // base64
  bold: string; // base64
}

type Rgb = [number, number, number];

const PALETTES: Record<
  PlayerCardData['theme'],
  { main: Rgb; dark: Rgb; soft: Rgb }
> = {
  green: { main: [20, 111, 66], dark: [18, 48, 33], soft: [234, 245, 238] },
  blue: { main: [29, 78, 216], dark: [17, 36, 78], soft: [232, 240, 255] },
  graphite: { main: [45, 55, 72], dark: [26, 32, 44], soft: [240, 243, 247] },
};

let browserFontsPromise: Promise<PdfFonts> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Loads DejaVu TTF from public/fonts (bundled locally with diacritics support). */
export function loadPdfFontsInBrowser(): Promise<PdfFonts> {
  if (!browserFontsPromise) {
    const base = ((import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL || '/').replace(/\/$/, '');
    browserFontsPromise = Promise.all([
      fetch(`${base}/fonts/DejaVuSans.ttf`).then((r) => {
        if (!r.ok) throw new Error('Nepodarilo sa načítať font pre PDF.');
        return r.arrayBuffer();
      }),
      fetch(`${base}/fonts/DejaVuSans-Bold.ttf`).then((r) => {
        if (!r.ok) throw new Error('Nepodarilo sa načítať tučný font pre PDF.');
        return r.arrayBuffer();
      }),
    ])
      .then(([regular, bold]) => ({
        regular: arrayBufferToBase64(regular),
        bold: arrayBufferToBase64(bold),
      }))
      .catch((err) => {
        browserFontsPromise = null;
        throw err;
      });
  }
  return browserFontsPromise;
}

export function generateStatCardPdf(data: PlayerCardData, fonts: PdfFonts): Uint8Array {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  doc.addFileToVFS('DejaVuSans.ttf', fonts.regular);
  doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', fonts.bold);
  doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
  doc.setFont('DejaVu', 'normal');
  doc.setProperties({
    title: `${data.playerName} – štatistická karta SpinTrack`,
    subject: `SpinTrack štatistická karta ${data.periodLabel}`,
    author: 'SpinTrack',
  });

  const palette = PALETTES[data.theme] || PALETTES.green;
  const W = 210;
  const M = 14;
  const CW = W - M * 2;
  let y = 0;

  const text = (
    value: string,
    x: number,
    yy: number,
    opts: {
      size?: number;
      bold?: boolean;
      color?: Rgb;
      align?: 'left' | 'right' | 'center';
    } = {},
  ) => {
    doc.setFont('DejaVu', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(opts.size ?? 9.5);
    doc.setTextColor(...(opts.color || [32, 43, 38]));
    doc.text(value || '–', x, yy, { align: opts.align || 'left' });
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > 276) {
      doc.addPage();
      y = 16;
    }
  };

  const sectionTitle = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 24 : 18);
    doc.setFillColor(...palette.main);
    doc.roundedRect(M, y, 3, 6, 1, 1, 'F');
    text(title, M + 6, y + 4.5, { size: 11, bold: true, color: palette.dark });
    y += subtitle ? 5.5 : 8;
    if (subtitle) {
      text(subtitle, M + 6, y, { size: 7.5, color: [110, 124, 116] });
      y += 5;
    }
  };

  const drawTable = (
    headers: string[],
    rows: string[][],
    widths: number[],
    aligns: ('left' | 'right' | 'center')[] = [],
  ) => {
    const rowH = 6.6;
    if (!rows.length) return;
    const drawHdr = () => {
      doc.setFillColor(...palette.soft);
      doc.rect(M, y, CW, rowH, 'F');
      let x = M;
      headers.forEach((h, c) => {
        const align = aligns[c] || 'left';
        const tx =
          align === 'right'
            ? x + widths[c] - 2
            : align === 'center'
              ? x + widths[c] / 2
              : x + 2.5;
        text(fitText(doc, h, widths[c] - 4, 7.6), tx, y + 4.4, {
          size: 7.6,
          bold: true,
          color: palette.dark,
          align,
        });
        x += widths[c];
      });
      y += rowH;
    };
    ensureSpace(rowH * 2);
    drawHdr();
    rows.forEach((row, index) => {
      if (y + rowH > 274) {
        doc.addPage();
        y = 16;
        drawHdr();
      }
      if (index % 2 === 0) {
        doc.setFillColor(249, 251, 250);
        doc.rect(M, y, CW, rowH, 'F');
      }
      let x = M;
      row.forEach((cell, c) => {
        const align = aligns[c] || 'left';
        const tx =
          align === 'right'
            ? x + widths[c] - 2
            : align === 'center'
              ? x + widths[c] / 2
              : x + 2.5;
        text(fitText(doc, cell, widths[c] - 4, 8), tx, y + 4.4, { size: 8, align });
        x += widths[c];
      });
      y += rowH;
    });
    y += 3;
  };

  // ---------- HEADER BANNER ----------
  doc.setFillColor(...palette.dark);
  doc.rect(0, 0, W, 46, 'F');
  doc.setFillColor(...palette.main);
  doc.rect(0, 42, W, 4, 'F');
  text(data.title, M, 14, { size: 10, bold: true, color: [170, 235, 197] });
  text(fitText(doc, data.playerName, 120, 20), M, 24, {
    size: 20,
    bold: true,
    color: [255, 255, 255],
  });
  text(fitText(doc, `Klub: ${data.clubText}`, 120, 10), M, 32, {
    size: 10,
    color: [225, 236, 230],
  });
  text(fitText(doc, `Obdobie: ${data.periodLabel}`, 120, 9), M, 38.5, {
    size: 9,
    color: [225, 236, 230],
  });

  const hasPhoto = Boolean(data.photoDataUrl && data.photoDataUrl.startsWith('data:image/'));
  if (hasPhoto) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(W - M - 34, 7, 34, 32, 3, 3, 'F');
      doc.addImage(data.photoDataUrl, 'JPEG', W - M - 33, 8, 32, 30, undefined, 'FAST');
    } catch {
      // Ignore unsupported raster encodings; PDF remains valid.
    }
  }
  text(`Vytvorené: ${data.generatedAt}`, hasPhoto ? W - M - 38 : W - M, hasPhoto ? 11 : 14, {
    size: 6.5,
    color: [205, 220, 212],
    align: 'right',
  });

  y = 54;

  // ---------- SUMMARY TILES ----------
  const s = data.summary;
  const tiles: { label: string; value: string; sub?: string }[] = [];
  if (data.showResults) {
    tiles.push({ label: 'Dvojhry (obdobie)', value: String(s.played), sub: `${s.wins} V / ${s.losses} P` });
    tiles.push({
      label: 'Úspešnosť',
      value: s.winRate != null ? `${s.winRate} %` : '–',
      sub: `${s.sstzWins} výhier v SSTZ`,
    });
  }
  if (data.showTrainings) {
    tiles.push({ label: 'Tréningy', value: String(s.trainings), sub: `${s.trainingHours} hodín` });
    tiles.push({
      label: 'Aktívne dni',
      value: String(s.activeDays),
      sub: `Najdlhšia séria: ${s.bestWinStreak}`,
    });
  }
  if (data.elo.visible && tiles.length < 4) {
    tiles.push({
      label: 'ELO SpinTrack*',
      value: String(data.elo.current),
      sub: `${data.elo.delta >= 0 ? '+' : ''}${data.elo.delta} v období`,
    });
  }
  if (tiles.length) {
    const cols = Math.min(4, tiles.length);
    const gap = 3;
    const w = (CW - gap * (cols - 1)) / cols;
    tiles.slice(0, 4).forEach((t, idx) => {
      const x = M + idx * (w + gap);
      doc.setFillColor(...palette.soft);
      doc.roundedRect(x, y, w, 22, 2, 2, 'F');
      text(t.label, x + w / 2, y + 6.2, { size: 7.4, color: palette.main, align: 'center' });
      text(t.value, x + w / 2, y + 14.5, {
        size: 15,
        bold: true,
        color: palette.dark,
        align: 'center',
      });
      text(fitText(doc, t.sub || '', w - 3, 7), x + w / 2, y + 19.5, {
        size: 7,
        color: [90, 105, 96],
        align: 'center',
      });
    });
    y += 27;
  }

  // ---------- ELO BLOCK ----------
  if (data.elo.visible) {
    sectionTitle('Vývoj orientačného ELO', data.elo.disclaimer);
    doc.setFillColor(250, 251, 250);
    doc.setDrawColor(220, 230, 224);
    doc.roundedRect(M, y, CW, 16, 2, 2, 'FD');
    text(`Aktuálne: ${data.elo.current}`, M + 4, y + 6.5, {
      size: 9.5,
      bold: true,
      color: palette.dark,
    });
    text(`Najvyššie: ${data.elo.peak}`, M + 56, y + 6.5, { size: 9 });
    text(`Zápasov v modeli: ${data.elo.games}`, M + 104, y + 6.5, { size: 9 });
    text(`Zmena v období: ${data.elo.delta >= 0 ? '+' : ''}${data.elo.delta}`, M + 4, y + 12, {
      size: 8.5,
      bold: true,
      color: data.elo.delta >= 0 ? palette.main : [190, 40, 40],
    });
    text(fitText(doc, data.elo.scopeLabel, 96, 8), W - M - 4, y + 12, {
      size: 8,
      align: 'right',
      color: [100, 110, 105],
    });
    y += 21;
  }

  // ---------- MONTHLY TABLE ----------
  if (data.showResults && data.monthly.length) {
    sectionTitle('Prehľad podľa mesiacov');
    drawTable(
      ['Mesiac', 'Dvojhry', 'V – P', 'Úspešnosť', 'Tréning', 'ELO na konci*'],
      data.monthly.map((m) => [
        m.label,
        String(m.played),
        `${m.wins}–${m.losses}`,
        m.winRate != null ? `${m.winRate} %` : '–',
        `${m.trainingHours} h`,
        String(m.elo),
      ]),
      [40, 26, 26, 28, 28, CW - 148],
      ['left', 'center', 'center', 'right', 'right', 'right'],
    );
  }

  // ---------- COMPETITIONS BREAKDOWN ----------
  if (data.showResults || data.showTrainings) {
    sectionTitle('Rozdelenie aktivít v období');
    const rows: string[][] = [];
    if (data.showResults) {
      rows.push([
        'Ligové dvojhry (osobné výsledky hráča)',
        String(s.leaguePlayed),
        `${s.sstzPlayed} oficiálnych SSTZ dvojhier spolu`,
      ]);
      rows.push([
        'Turnajové dvojhry',
        String(s.tournamentMatches),
        `Počet turnajov v období: ${s.tournaments}`,
      ]);
      rows.push([
        'Priateľské a tréningové zápasy',
        String(s.friendlyPlayed),
        `Najdlhšia séria výhier: ${s.bestWinStreak}`,
      ]);
      if (s.setsWon || s.setsLost || s.pointsWon || s.pointsLost) {
        rows.push([
          'Skóre setov a bodov (len reálne zapísané)',
          `Sety ${s.setsWon}:${s.setsLost}`,
          `Body ${s.pointsWon}:${s.pointsLost}`,
        ]);
      }
      if (s.doublesPlayed) {
        rows.push([
          'Štvorhry (súhrn, nie súčasť osobného ELO)',
          `${s.doublesWins} výhier z ${s.doublesPlayed}`,
          'Do osobného ELO sa štvorhry nepočítajú',
        ]);
      }
    }
    if (data.showTrainings) {
      rows.push([
        'Absolvované tréningy',
        `${s.trainings} tréningov (${s.trainingHours} h)`,
        'Plánované tréningy sa započítajú až po absolvovaní',
      ]);
    }
    drawTable(['Kategória', 'Výsledok', 'Poznámka'], rows, [80, 46, CW - 126]);
  }

  // ---------- OPPONENTS ----------
  if (data.opponents.length) {
    sectionTitle('Súperi v zvolenom období');
    drawTable(
      ['Súper', 'Zápasy', 'V', 'P', 'Úspešnosť'],
      data.opponents.map((o) => [
        o.name,
        String(o.played),
        String(o.wins),
        String(o.losses),
        `${o.winRate} %`,
      ]),
      [80, 25, 22, 22, CW - 149],
      ['left', 'center', 'center', 'center', 'right'],
    );
  }

  // ---------- SSTZ CONNECTION & CAREER ----------
  if (data.showSstzCareer && data.sstzCareer.connected) {
    sectionTitle(
      'Prepojenie so SSTZ',
      'Importovaná kariéra zo stolnytenis.info a SSTZ turnaje (prehľad celého importu)',
    );
    text(
      fitText(
        doc,
        `${data.sstzCareer.name}${data.sstzCareer.clubName ? ` · ${data.sstzCareer.clubName}` : ''}${data.sstzCareer.association ? ` · ${data.sstzCareer.association}` : ''}`,
        CW,
        9,
      ),
      M,
      y,
      { size: 9 },
    );
    y += 5.5;
    if (data.sstzCareer.singlesPlayed || data.sstzCareer.doublesPlayed) {
      const summaryLine = `Importovaná liga: ${data.sstzCareer.singlesWon} výhier z ${data.sstzCareer.singlesPlayed} singlov${data.sstzCareer.doublesPlayed ? `, štvorhry ${data.sstzCareer.doublesWon}/${data.sstzCareer.doublesPlayed}` : ''}.`;
      const lines = doc.splitTextToSize(summaryLine, CW) as string[];
      text(lines.join(' '), M, y, { size: 8.3, color: [80, 95, 86] });
      y += lines.length * 4.5 + 2;
    }
    if (data.sstzCareer.seasons.length) {
      drawTable(
        ['Sezóna', 'Liga / súťaž', 'Singl V/Z', 'Štvorhry V/Z'],
        data.sstzCareer.seasons.map((row) => [
          row.season,
          row.league,
          row.singles,
          row.doubles,
        ]),
        [38, 78, 32, CW - 148],
      );
    } else {
      y += 3;
    }
  }

  // ---------- OFFICIAL SSTZ RANKINGS (live-verified only) ----------
  if (data.official) {
    sectionTitle('Oficiálne rebríčky SSTZ', 'Načítané priamo z webu sstz.sk – nie orientačné ELO');
    drawTable(
      ['Kategória / súťaž', 'Pozícia', 'Body'],
      data.official.rankings.map((r) => [r.category, r.position, r.points]),
      [108, 28, CW - 136],
      ['left', 'center', 'right'],
    );
    ensureSpace(12);
    text(fitText(doc, `Zdroj: ${data.official.sourceUrl}`, CW, 7.2), M, y, {
      size: 7.2,
      color: [80, 95, 86],
    });
    y += 4.2;
    text(`Kontrolované na sstz.sk: ${data.official.checkedAt}`, M, y, {
      size: 7.2,
      color: [80, 95, 86],
    });
    y += 7;
  }

  // ---------- GOALS ----------
  if (data.goals.length) {
    sectionTitle('Ciele hráča');
    for (const g of data.goals) {
      ensureSpace(14);
      text(fitText(doc, g.title, 95, 8.5), M, y + 3, { size: 8.5, bold: true });
      text(fitText(doc, g.label, 76, 7.5), M + CW, y + 3, {
        size: 7.4,
        align: 'right',
        color: [80, 95, 86],
      });
      doc.setFillColor(232, 238, 234);
      doc.roundedRect(M, y + 5, CW, 3.5, 1.5, 1.5, 'F');
      if (g.percent > 0) {
        doc.setFillColor(...palette.main);
        doc.roundedRect(
          M,
          y + 5,
          Math.max(4, (CW * g.percent) / 100),
          3.5,
          1.5,
          1.5,
          'F',
        );
      }
      y += 11;
    }
  }

  // ---------- NOTE ----------
  if (data.note) {
    sectionTitle('Poznámka hráča');
    const lines = doc.splitTextToSize(data.note, CW - 6) as string[];
    const visibleLines = lines.slice(0, 8);
    ensureSpace(visibleLines.length * 4.5 + 6);
    text(visibleLines.join(' '), M + 3, y + 1, { size: 8.5 });
    y += visibleLines.length * 4.5 + 5;
  }

  // ---------- FOOTERS ON EVERY PAGE ----------
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(215, 225, 219);
    doc.line(M, 283, W - M, 283);
    text(data.elo.disclaimer, M, 288, { size: 6.8, color: [115, 128, 120] });
    text(`SpinTrack · Strana ${p} z ${pageCount}`, W - M, 288, {
      size: 7,
      color: [115, 128, 120],
      align: 'right',
    });
  }

  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer);
}

export async function downloadStatCardPdf(
  data: PlayerCardData,
  loadFonts: () => Promise<PdfFonts> = loadPdfFontsInBrowser,
  filename?: string,
): Promise<void> {
  const fonts = await loadFonts();
  const bytes = generateStatCardPdf(data, fonts);
  const safeName =
    filename ||
    `${data.playerName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'hrac'}-statisticka-karta-${data.from.slice(0, 7)}.pdf`;
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function fitText(doc: jsPDF, value: string, maxWidth: number, fontSize: number): string {
  doc.setFontSize(fontSize);
  const s = String(value ?? '');
  if (doc.getTextWidth(s) <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && doc.getTextWidth(`${out}…`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}
