// Functions shared by the browser and Node tests. Keep original IRCC fields for
// distribution snapshots, historical version names and accurate CSV exports.
const DrawData = (() => {
    function label(name) {
        const clean = name.trim().replace(/,?\s*(?:\d{4}-)?\(?Version\s*\d+\)?$/i, '').trim();
        const aliases = {
            'french-language proficiency': 'French language proficiency',
            'trades occupations': 'Trade occupations',
            'healthcare and social services occupations': 'Healthcare and social services occupations',
            'transport occupations': 'Transport occupations'
        };
        return Object.hasOwn(aliases, clean.toLowerCase()) ? aliases[clean.toLowerCase()] : clean;
    }

    function numeric(value) {
        const stripped = String(value).replaceAll(',', '').trim();
        return /^\d+$/.test(stripped) ? Number(stripped) : NaN;
    }

    function normalize(data) {
        if (!Array.isArray(data?.rounds)) throw Error('Missing rounds');
        const rows = data.rounds.map(raw => ({
            id: String(raw?.drawNumber ?? '').trim(),
            category: label(String(raw?.drawName ?? '')),
            date: String(raw?.drawDate ?? ''),
            score: numeric(raw?.drawCRS),
            invitations: numeric(raw?.drawSize),
            raw
        })).filter(r => r.id && r.category && /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
            Number.isFinite(Date.parse(r.date)) && new Date(r.date).toISOString().startsWith(r.date) &&
            r.score <= 1200 && Number.isSafeInteger(r.invitations));
        if (!rows.length) throw Error('Missing valid rounds');
        return rows.sort((a,b) => b.date.localeCompare(a.date));
    }

    function selection(categories, wanted) {
        const available = values => [...new Set(values)].filter(c => categories.includes(c));
        const chosen = Array.isArray(wanted) ? available(wanted) : [];
        if (chosen.length) return chosen;
        return available([categories[0], 'Canadian Experience Class', 'French language proficiency', ...categories]).slice(0, 3);
    }

    function summary(rows) {
        const fields = [1,2,3,9,15,16,17];
        const bands = ['601–1200','501–600','451–500','401–450','351–400','301–350','0–300'];
        const latest = rows.find(r => r.raw.drawDistributionAsOn && numeric(r.raw.dd18) > 0 &&
            fields.every(k => Number.isFinite(numeric(r.raw['dd'+k]))));
        if (!latest) return null;
        return {
            date: latest.raw.drawDistributionAsOn,
            total: numeric(latest.raw.dd18),
            bands: bands.map((label,i) => ({label, value:numeric(latest.raw['dd'+fields[i]])}))
        };
    }

    return {normalize, selection, summary};
})();
if (typeof module !== 'undefined') module.exports = DrawData;
