export const DEFAULT_CATEGORIES = [
  { name: 'Combustível', type: 'expense', color: '#f97316' },
  { name: 'Alimentação', type: 'expense', color: '#ef4444' },
  { name: 'Supermercado', type: 'expense', color: '#10b981' },
  { name: 'Saúde & Farmácia', type: 'expense', color: '#06b6d4' },
  { name: 'Hospedagem & Lazer', type: 'expense', color: '#8b5cf6' },
  { name: 'Pets', type: 'expense', color: '#ec4899' },
  { name: 'Auto & Peças', type: 'expense', color: '#64748b' },
  { name: 'Transferências & Pessoas', type: 'expense', color: '#eab308' },
  { name: 'Parcelamentos', type: 'expense', color: '#dc2626' },
  { name: 'Outros Gastos', type: 'expense', color: '#6366f1' },
  { name: 'Salário', type: 'income', color: '#22c55e' },
  { name: 'Freelas & Extras', type: 'income', color: '#14b8a6' },
  { name: 'Outras Receitas', type: 'income', color: '#3b82f6' },
];

export function inferCategoryName(description) {
  const d = String(description || '').toLowerCase();
  if (d.includes('posto') || d.includes('combust') || d.includes('ipiranga')) return 'Combustível';
  if (d.includes('superbom') || d.includes('confiança') || d.includes('mercadinho') || d.includes('panelão')) return 'Supermercado';
  if (d.includes('farma') || d.includes('drogaria')) return 'Saúde & Farmácia';
  if (d.includes('petz')) return 'Pets';
  if (d.includes('hotel') || d.includes('shopping') || d.includes('pilequinho') || d.includes('festa')) return 'Hospedagem & Lazer';
  if (d.includes('peças') || d.includes('motocross') || d.includes('cabrera')) return 'Auto & Peças';
  if (
    d.includes('luk pan') ||
    d.includes('espetinho') ||
    d.includes('churrasc') ||
    d.includes('pastel') ||
    d.includes('salgados') ||
    d.includes('lanches') ||
    d.includes('pizzaria') ||
    d.includes('doce') ||
    d.includes('piripaque') ||
    d.includes('abril em portugal') ||
    d.includes('elefantinho')
  ) {
    return 'Alimentação';
  }
  if (/^\d{8}/.test(d) || d.includes('nathally') || d.includes('lealdeoliveira') || d.includes('henrique')) {
    return 'Transferências & Pessoas';
  }
  return 'Outros Gastos';
}

export const INITIAL_EXPENSES = [
  ['2026-12-07', 'Superbom Supermarkets - Araruna', 30.28],
  ['2026-12-06', 'Luk Pan', 15],
  ['2026-12-05', 'NathallyFernanda', 16],
  ['2026-12-04', 'POSTO B', 40],
  ['2026-12-03', 'Espetinho do Bahia', 47],
  ['2026-12-03', 'Luk Pan', 14.5],
  ['2026-12-02', 'CONFIANÇA', 32.94],
  ['2026-12-02', 'Luk Pan', 17],
  ['2026-12-01', 'Posto Santa Luzia de Bauru Ltda', 40],
  ['2026-12-01', 'Brasa Sul Churrascaria e Pizzaria', 74.33],
  ['2026-12-01', 'Baitacas Lanches e Pizzaria', 39.4],
  ['2026-11-30', 'Luk Pan', 16.5],
  ['2026-11-29', '65031670Gisele', 35],
  ['2026-11-29', 'Mania de pastel', 29],
  ['2026-11-29', 'Luk Pan', 16.5],
  ['2026-11-28', 'Posto vila souto', 40],
  ['2026-11-28', 'DJALMA SALGADOS', 14],
  ['2026-11-28', 'Luk Pan', 24],
  ['2026-11-27', 'HENRIQUE TOSHIAKI MAT', 28],
  ['2026-11-27', 'Ponto Fixo', 60],
  ['2026-11-27', 'POSTO FATIMA', 40],
  ['2026-11-26', 'Posto de Combustíveis e Conveniência Bauru 10', 40],
  ['2026-11-26', 'PETZ BAURU', 13.29],
  ['2026-11-25', 'AutoPostoMarlimli', 40],
  ['2026-11-23', 'Posto vila souto', 40],
  ['2026-11-23', '49809016Estefani', 40],
  ['2026-11-22', 'Shopping Mall - Villa Gusto', 71.41],
  ['2026-11-21', 'Churrasco Grego', 54],
  ['2026-11-21', 'Hotel Príncipe', 190],
  ['2026-11-21', 'Sempre Bella', 150],
  ['2026-11-21', 'Pilequinho', 63],
  ['2026-11-21', 'Doce Cabana - Doces Caseiros', 53],
  ['2026-11-21', 'Auto Posto Garbras Bauru Jahu Ltda', 40],
  ['2026-11-21', 'DJALMA SALGADOS', 12],
  ['2026-11-21', 'INFPAY* 67841852 JAIRO', 16],
  ['2026-11-21', 'Piripaque do chaves', 16],
  ['2026-11-20', 'Luk Pan', 12],
  ['2026-11-19', 'POSTO ESTACAO COMERCIO', 40],
  ['2026-11-19', '50121922Bruno', 40],
  ['2026-11-19', 'Rede HR Posto Barbara', 40.02],
  ['2026-11-19', 'Luk Pan', 27.5],
  ['2026-11-19', 'POSTO B', 40],
  ['2026-11-18', 'Espetinho do Bahia', 62],
  ['2026-11-18', 'FARMA CENTRO CONFIAN', 49.9],
  ['2026-11-18', 'Drogaria Total Jd América', 39.9],
  ['2026-11-18', 'Posto Ipiranga', 40],
  ['2026-11-18', 'Luk Pan', 30],
  ['2026-11-17', '55707155 ANA MARIA ROS', 53.24],
  ['2026-11-17', 'Abril em Portugal', 18],
  ['2026-11-17', 'PostoSetee', 40],
  ['2026-11-17', 'MP *MERCADINHO', 49.93],
  ['2026-11-16', 'Elefantinho', 40],
  ['2026-11-14', 'Supermercado Panelão', 20.99],
  ['2026-11-14', 'Sabor De Festa', 43],
  ['2026-11-14', 'Elefantinho', 40],
  ['2026-11-14', 'DJALMA SALGADOS', 14],
  ['2026-11-13', 'PADARIA LUK PAN', 39.5],
  ['2026-11-12', 'Luk Pan', 18.5],
  ['2026-11-11', 'POSTO FATIMA', 40],
  ['2026-11-10', 'AUTO POSTO SANTO ANGE', 40],
  ['2026-11-09', 'NacoesComercioDe', 40],
  ['2026-11-08', 'AutoPostoMarlimli', 40],
  ['2026-11-08', '53852875Matheus', 16.9],
  ['2026-11-08', 'LANCHES ALAMEDA QUALITY', 39.9],
  ['2026-11-08', 'TokuharaPastel', 26],
  ['2026-11-08', 'Piripaque do chaves', 16],
  ['2026-11-07', 'Posto vila souto', 40],
  ['2026-11-07', 'Luk Pan', 27],
  ['2026-11-06', 'POSTO B', 40],
  ['2026-11-06', 'Luk Pan', 32],
  ['2026-11-06', 'HF ESPETINHOS', 10],
  ['2026-11-06', 'CONFIANÇA', 17.35],
  ['2026-11-05', 'Paladar Pastel em Agudos', 47.9],
  ['2026-11-05', 'Posto Ipiranga', 30],
  ['2026-11-05', 'Posto Ipiranga', 40],
  ['2026-11-04', 'LealDeOliveira', 23.8],
  ['2026-11-04', 'Posto de Combustíveis e Conveniência Bauru 10', 31.21],
  ['2026-11-04', '- Peças e Acessórios (Loja Motocross)', 115],
  ['2026-11-03', 'Posto de Combustíveis e Conveniência Bauru 10', 40],
];

export const INITIAL_INSTALLMENTS = [
  ['2026-01-10', 'JIM COM* 57285901 ANT', 11, 12, 614.53, 1, 614.53, 7374.36],
  ['2026-02-05', 'JIM COM* 57285901 ANT', 10, 10, 72.63, 0, 0, 726.3],
  ['2026-07-21', 'CABRERA CENTRO AUTOMOT', 5, 5, 128, 0, 0, 640],
  ['2026-08-11', 'JIM COM* 57285901 ANT', 4, 4, 1233.46, 0, 0, 4933.84],
  ['2026-09-10', 'JIM COM* 57285901 ANT', 3, 5, 1110.55, 2, 2221.1, 5552.75],
  ['2026-09-14', 'JIM COM* 57285901 ANT', 3, 3, 144.74, 0, 0, 434.22],
  ['2026-10-13', 'JIM COM* 57285901 ANT', 2, 5, 1267.4, 3, 3802.2, 6337],
  ['2026-10-13', 'JIM COM* 57285901 ANT', 2, 5, 201.85, 3, 605.55, 1009.25],
  ['2026-10-30', 'MP *OPESCADOR', 2, 2, 219.28, 0, 0, 438.56],
  ['2026-11-11', 'INFPAY* 57285901 ANTO', 1, 5, 1487.63, 4, 5950.52, 7438.15],
];

export async function seedPersonalFinanceForUser(client, userId) {
  const existing = await client.query(
    'SELECT COUNT(*)::int AS count FROM public.personal_finance_categories WHERE user_id=$1',
    [userId],
  );
  if (existing.rows[0].count > 0) return { seeded: false };

  const categoryMap = new Map();
  for (const cat of DEFAULT_CATEGORIES) {
    const res = await client.query(
      'INSERT INTO public.personal_finance_categories(user_id, name, type, color) VALUES($1, $2, $3, $4) RETURNING id, name, type',
      [userId, cat.name, cat.type, cat.color],
    );
    categoryMap.set(`${cat.name}:${cat.type}`, res.rows[0].id);
  }

  for (const [occurredOn, description, amount] of INITIAL_EXPENSES) {
    const catName = inferCategoryName(description);
    const categoryId = categoryMap.get(`${catName}:expense`) ?? categoryMap.get('Outros Gastos:expense') ?? null;
    await client.query(
      `INSERT INTO public.personal_finance_transactions(user_id, category_id, type, description, amount, occurred_on, source)
       VALUES($1, $2, 'expense', $3, $4, $5, 'seed')`,
      [userId, categoryId, description, amount, occurredOn],
    );
  }

  const installmentCatId = categoryMap.get('Parcelamentos:expense') ?? null;
  for (const [purchaseDate, description, currentInst, totalInst, instAmt, remInst, remAmt, totalAmt] of INITIAL_INSTALLMENTS) {
    await client.query(
      `INSERT INTO public.personal_finance_installments(
         user_id, category_id, purchase_date, description, current_installment,
         total_installments, installment_amount, remaining_installments, remaining_amount, total_amount, reference_month
       ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, '2026-12')`,
      [userId, installmentCatId, purchaseDate, description, currentInst, totalInst, instAmt, remInst, remAmt, totalAmt],
    );
  }

  return { seeded: true, expenses: INITIAL_EXPENSES.length, installments: INITIAL_INSTALLMENTS.length };
}
