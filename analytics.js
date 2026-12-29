(() => {
    'use strict';

    // dd3 and dd9 are subtotals. Including them here would double-count candidates.
    const bands = [
        [601, 1200, 'dd1'], [501, 600, 'dd2'],
        [491, 500, 'dd4'], [481, 490, 'dd5'], [471, 480, 'dd6'],
        [461, 470, 'dd7'], [451, 460, 'dd8'], [441, 450, 'dd10'],
        [431, 440, 'dd11'], [421, 430, 'dd12'], [411, 420, 'dd13'],
        [401, 410, 'dd14'], [351, 400, 'dd15'], [301, 350, 'dd16'], [0, 300, 'dd17']
    ];
    const bandLabel = i => bands[i][0] + '–' + bands[i][1];
    const format = value => value == null ? '—' : value.toLocaleString('en-US');
    const dateFormat = new Intl.DateTimeFormat('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
    });
    const dateLabel = date => dateFormat.format(new Date(date));
    const days = (later, earlier) => (Date.parse(later) - Date.parse(earlier)) / 86400000;

    function count(value) {
        const text = String(value ?? '').trim().replaceAll(',', '');
        return /^\d+$/.test(text) ? Number(text) : null;
    }

    function snapshots(rows) {
        const byDate = new Map();
        for (const {raw} of rows) {
            if (!raw?.drawDistributionAsOn) continue;
            const total = count(raw.dd18);
            if (!total) continue; // Older draws have zero placeholders.
            const stamp = String(raw.drawDistributionAsOn).trim();
            const date = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(stamp) ? stamp : stamp + ' UTC');
            if (!Number.isFinite(date) || byDate.has(date)) continue;
            byDate.set(date, {date, total, counts: bands.map(([, , key]) => count(raw[key]))});
        }
        return [...byDate.values()].sort((a, b) => b.date - a.date);
    }

    function change(now, before) {
        if (now == null || before == null) return '—';
        const diff = now - before;
        return (diff > 0 ? '+' : '') + format(diff);
    }

    function summary(now, before, index, score) {
        function metric(label, current, previous) {
            return `<div><span>${label}</span><strong>${format(current)}</strong>
                ${before ? `<small>${change(current, previous)} since ${dateLabel(before.date)}</small>` : ''}
            </div>`;
        }
        const total = metric('All candidates', now.total, before?.total);
        if (index < 0) {
            return `<div class="analytics-summary">${total}
                <p>Add your CRS score to see how many candidates are in your band and in higher bands.</p></div>`;
        }
        const above = snapshot => {
            if (!snapshot) return null;
            const values = snapshot.counts.slice(0, index);
            return values.includes(null) ? null : values.reduce((sum, value) => sum + value, 0);
        };
        return `<div class="analytics-summary">${total}
            ${metric('Your band · ' + bandLabel(index), now.counts[index], before?.counts[index])}
            ${metric('In higher bands', above(now), above(before))}
        </div>
        <p class="analytics-note">Your score of ${score} falls in the ${bandLabel(index)} band. Scores within this band are grouped, so your exact rank is unknown.</p>`;
    }

    function distribution(now, before, index) {
        const max = Math.max(1, ...now.counts);
        const rows = now.counts.map((value, i) => {
            const width = value == null ? 0 : value * 100 / max;
            return `<tr class="${i === index ? 'analytics-active' : ''}">
                <th scope="row">${bandLabel(i)}${i === index ? ' · You' : ''}</th>
                <td><div class="analytics-bar"><i style="width:${width}%"></i></div></td>
                <td>${format(value)}</td>
                <td>${change(value, before?.counts[i])}</td>
            </tr>`;
        });
        return `<section class="panel">
            <h2>Score distribution</h2>
            <p class="analytics-note">${before ? 'Change since ' + dateLabel(before.date) : 'No previous snapshot available'}</p>
            <table class="analytics-bars" aria-label="Candidate counts by CRS score">
                <thead><tr><th colspan="2" scope="col">CRS range</th><th scope="col">Candidates</th><th scope="col">Change</th></tr></thead>
                <tbody>${rows.join('')}</tbody>
            </table>
            ${now.counts.includes(null) ? '<p class="analytics-note">A dash indicates missing data.</p>' : ''}
        </section>`;
    }

    function heatmap(root, history, scoreBand) {
        // Normalize across the entire history of each band so small bands remain legible.
        const scales = bands.map((_, i) => {
            const values = history.map(s => s.counts[i]).filter(n => n != null);
            return {low: Math.min(...values), high: Math.max(...values)};
        });
        const pageSize = 10;
        let offset = 0;

        root.innerHTML = `<div class="analytics-heading">
            <h2>Pool heatmap</h2>
            <div>
                <button type="button" aria-label="Earlier snapshots">←</button>
                <button type="button" aria-label="Later snapshots">→</button>
            </div>
            </div>
            <p class="analytics-note">Stronger colour means more candidates within each row.</p>
            <div class="analytics-matrix"></div>
            <output class="analytics-readout"></output>`;
        const [earlier, later] = root.querySelectorAll('button');
        const matrix = root.querySelector('.analytics-matrix');
        const readout = root.querySelector('output');

        function draw() {
            const items = history.slice(offset, offset + pageSize).reverse();
            earlier.disabled = offset + pageSize >= history.length;
            later.disabled = offset === 0;
            const range = items.length > 1
                ? dateLabel(items[0].date) + ' – ' + dateLabel(items.at(-1).date)
                : dateLabel(items[0].date);
            const activeBand = scoreBand >= 0 ? scoreBand : 0;
            matrix.innerHTML = `<div class="analytics-dates"><span>CRS</span>${range}</div>
                <div class="analytics-cells" style="--columns:${items.length}">
                ${bands.map((_, i) => {
                    const {low, high} = scales[i];
                    return `<span class="${i === scoreBand ? 'analytics-active' : ''}">${bandLabel(i)}</span>` +
                        items.map(({date, counts}, j) => {
                            const value = counts[i];
                            const alpha = low === high ? 0.55 : 0.13 + 0.87 * (value - low) / (high - low);
                            const label = `${dateLabel(date)} · ${bandLabel(i)} CRS · ${value == null ? 'No data' : format(value) + ' candidates'}`;
                            const active = i === activeBand && j === items.length - 1;
                            return `<button type="button" tabindex="${active ? 0 : -1}" aria-label="${label}"
                                style="--intensity:${value == null ? 0 : alpha}">${value == null ? '–' : ''}</button>`;
                        }).join('');
                }).join('')}
                </div>`;
            const cells = [...matrix.querySelectorAll('button')];
            function inspect(cell) {
                readout.textContent = cell.getAttribute('aria-label');
            }
            let cursor = matrix.querySelector('[tabindex="0"]');
            inspect(cursor);
            for (const cell of cells) {
                cell.onpointerenter = cell.onclick = () => inspect(cell);
                cell.onfocus = () => {
                    cursor.tabIndex = -1;
                    cursor = cell;
                    cursor.tabIndex = 0;
                    inspect(cursor);
                };
                cell.onkeydown = event => {
                    const n = cells.indexOf(cell);
                    const width = items.length;
                    const moves = {
                        ArrowLeft: n % width ? -1 : 0, ArrowRight: (n + 1) % width ? 1 : 0,
                        ArrowUp: -width, ArrowDown: width
                    };
                    if (!(event.key in moves)) return;
                    event.preventDefault();
                    cells[n + moves[event.key]]?.focus();
                };
            }
        }
        earlier.onclick = () => { offset += pageSize; draw(); if (earlier.disabled) later.focus(); };
        later.onclick = () => { offset -= pageSize; draw(); if (later.disabled) earlier.focus(); };
        draw();
    }

    window.renderPool = function (root, {rows, score}) {
        const history = snapshots(rows);
        const [now, before] = history;
        if (!now) {
            root.innerHTML = '<p class="panel">No candidate pool snapshots are available for these draws.</p>';
            return;
        }
        const index = bands.findIndex(([low, high]) => score != null && score >= low && score <= high);
        root.innerHTML = `<div class="analytics-pool">
            <section class="panel">
                <h2>All categories · ${dateLabel(now.date)}</h2>
                ${summary(now, before, index, score)}
            </section>
            <div class="analytics-split">
                ${distribution(now, before, index)}
                <section class="panel analytics-heat"></section>
            </div>
        </div>`;
        heatmap(root.querySelector('.analytics-heat'), history, index);
    };

    function median(values) {
        const sorted = [...values].sort((a, b) => a - b);
        const i = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
    }

    window.renderFrequency = function (root, {rows, selected, color, escape, asOf = rows[0]?.date}) {
        if (!rows.length || !selected.length) {
            root.replaceChildren();
            return;
        }
        const summaries = selected.map(category => {
            const draws = rows.filter(row => row.category === category);
            if (!draws.length) return '';
            const intervals = draws.slice(1).map((draw, i) => days(draws[i].date, draw.date));
            const recent = draws.filter(draw => {
                const age = days(asOf, draw.date);
                return age >= 0 && age < 90;
            }).length;
            const elapsed = days(asOf, draws[0].date);
            const gap = intervals.length ? median(intervals) : null;
            const duration = n => format(n) + (n === 1 ? ' day' : ' days');
            const shortest = Math.min(...intervals);
            const longest = Math.max(...intervals);
            const stats = [
                ['Since last draw', duration(elapsed)],
                ['Draws in 90 days', recent],
                ['Median gap', gap == null ? '—' : duration(gap)],
                ['Gap range', !intervals.length ? '—' : shortest === longest ? duration(shortest) : shortest + '–' + longest + ' days'],
                ['Median CRS', format(median(draws.map(draw => draw.score)))]
            ];
            return `<div class="analytics-frequency-row">
                <div><h3><i style="background:${color(category)}"></i>${escape(category)}</h3>
                    <p class="analytics-note">${draws.length} ${draws.length === 1 ? 'draw' : 'draws'} · Last on ${dateLabel(draws[0].date)}</p>
                </div>
                <dl>${stats.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
            </div>`;
        });
        root.innerHTML = `<section class="panel analytics-frequency">
            <h2>Draw frequency</h2>
            <p class="analytics-note">Full history through ${dateLabel(asOf)}. Gaps measure the days between successive draws in each category.</p>
            ${summaries.join('')}
        </section>`;
    };
})();
