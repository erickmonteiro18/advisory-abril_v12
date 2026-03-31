// /api/sheets-sync.js

export const config = { maxDuration: 30 };

const SHEET_ID = '1AFY4M75vhZpvN6oEs-t1XyOHDxqJcyqlJGybpP_SaeU';

// CSV parser
function parseCSV(text) {
  const rows = [];
  let i = 0;

  while (i < text.length) {
    const row = [];
    let cell = '';
    let insideQuotes = false;

    while (i < text.length) {
      const char = text[i];

      if (char === '"') {
        insideQuotes = !insideQuotes;
      } else if (char === ',' && !insideQuotes) {
        row.push(cell.trim());
        cell = '';
      } else if ((char === '\n' || char === '\r') && !insideQuotes) {
        break;
      } else {
        cell += char;
      }

      i++;
    }

    row.push(cell.trim());
    rows.push(row);

    while (i < text.length && (text[i] === '\n' || text[i] === '\r')) i++;
  }

  return rows;
}

// fetch
async function fetchSheet(name) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(name)}&_t=${Date.now()}`;
  const res = await fetch(url);

  if (!res.ok) throw new Error(`Erro ao buscar aba: ${name}`);

  return parseCSV(await res.text());
}

// 🔥 NORMALIZA TEXTO (RESOLVE O BUG)
function normalize(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// helpers
function toDate(v) {
  if (!v) return null;

  const str = String(v).trim();

  if (str.includes('/')) {
    const parts = str.split('/');
    if (parts.length === 3) {
      return new Date(parts[2], parts[1] - 1, parts[0]);
    }
  }

  const d = new Date(str);
  return isNaN(d) ? null : d;
}

function num(v) {
  if (!v) return 0;

  let s = String(v).replace(/R\$\s*/g, '').trim();

  if (s.includes('.') && s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }

  const n = parseFloat(s.replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

// handler
export default async function handler(req, res) {
  try {
    const result = {
      vendas: {},
      leads: {}
    };

    // ═══════════════════════════════
    // VENDAS V2
    // ═══════════════════════════════
    const vendasRows = await fetchSheet('Acompanhamento de Vendas V2');

    const header = vendasRows[0].map(normalize);

    const colDate = header.findIndex(h => h.includes('data'));

    const colDigitalAum = header.findIndex(h =>
      h.includes('captacao') && h.includes('comercial')
    );

    const colConsultorAum = header.findIndex(h =>
      h.includes('captacao') && h.includes('consultoria')
    );

    const colDigitalCli = header.findIndex(h =>
      h.includes('quantidade') && h.includes('comercial')
    );

    const colConsultorCli = header.findIndex(h =>
      h.includes('quantidade') && h.includes('consultoria')
    );

    if (colDate === -1) throw new Error('Coluna DATA não encontrada');

    for (let i = 1; i < vendasRows.length; i++) {
      const row = vendasRows[i];

      const date = toDate(row[colDate]);
      if (!date) continue;

      const day = date.getDate();

      const digitalAum = num(row[colDigitalAum]);
      const consultorAum = num(row[colConsultorAum]);
      const digitalCli = num(row[colDigitalCli]);
      const consultorCli = num(row[colConsultorCli]);

      if (!result.vendas[day]) {
        result.vendas[day] = {
          aum: 0,
          clientes: 0,
          digitalAum: 0,
          digitalCli: 0,
          consultorAum: 0,
          consultorCli: 0
        };
      }

      result.vendas[day].aum += digitalAum + consultorAum;
      result.vendas[day].clientes += digitalCli + consultorCli;
      result.vendas[day].digitalAum += digitalAum;
      result.vendas[day].digitalCli += digitalCli;
      result.vendas[day].consultorAum += consultorAum;
      result.vendas[day].consultorCli += consultorCli;
    }

    // ═══════════════════════════════
    // LEADS (mantido)
    // ═══════════════════════════════
    const leadsRows = await fetchSheet('Visão de Leads');

    for (let i = 37; i < leadsRows.length; i++) {
      const row = leadsRows[i];

      const date = toDate(row[2]);
      if (!date) continue;

      const day = date.getDate();

      if (!result.leads[day]) {
        result.leads[day] = {
          aplicacao: 0,
          sessao: 0,
          leadmagnet: 0,
          mgm: 0
        };
      }

      result.leads[day].aplicacao += num(row[7]);
      result.leads[day].sessao += num(row[8]);
      result.leads[day].leadmagnet += num(row[9]);
      result.leads[day].mgm += num(row[10]);
    }

    return res.status(200).json({
      success: true,
      ...result
    });

  } catch (err) {
    return res.status(500).json({
      error: err.message
    });
  }
}