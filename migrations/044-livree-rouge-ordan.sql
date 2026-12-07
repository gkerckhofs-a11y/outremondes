UPDATE houses
SET colors = 'rouge carmin, cuivre et argent',
    arms = 'étoile de cuivre à huit branches au-dessus d’une ligne d’horizon d’argent, sur champ rouge carmin'
WHERE id = 'ordan' AND state = 'historique';

-- Align the three current canon passages with the register, preserving editorial history and other text.
UPDATE canon_editions
SET body = replace(replace(replace(body::text,
    'étoffes orange brûlé, gris et bleu nuit', 'étoffes rouge carmin rehaussées de cuivre et d’argent'),
    'orange brûlé, gris et bleu nuit', 'rouge carmin, cuivre et argent'),
    'étoile à huit branches au-dessus d’une ligne d’horizon', 'étoile de cuivre à huit branches au-dessus d’une ligne d’horizon d’argent, sur champ rouge carmin')::jsonb
WHERE state = 'publié' AND slug IN ('monde-1','monde-2','monde-9')
  AND body::text LIKE '%orange brûlé, gris et bleu nuit%';
