// One comparison panel, shared between Overview and Compare.
(() => {
    const DAY = 86400000;
    const modes = { score: 'CRS cutoff', invitations: 'Invitations', scatter: 'Scatter' };
    const ranges = { '3m': '3M', '6m': '6M', '1y': '1Y', '2y': '2Y', all: 'All' };
    const dateLabel = (day, short = false) => new Date(day * DAY).toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: short ? '2-digit' : 'numeric', timeZone: 'UTC',
    });
    const format = n => n.toLocaleString('en-CA');
    const markers = [
        '<circle r="3.8"/>', '<rect x="-3.5" y="-3.5" width="7" height="7" rx="1"/>',
        '<path d="M0 -5L5 0 0 5 -5 0Z"/>', '<path d="M0 -5L4.5 3.5H-4.5Z"/>',
    ];
    let observer, mode = 'score', hidden = new Set(), showScore = true, zoom, previousKey;

    // Share the view only. The visitor's own score and its visibility stay local.
    window.addChartParams = params => {
        params.set('chart', mode);
        for (const name of hidden) params.append('hide', name);
        if (zoom) {
            params.set('start', new Date(zoom[0] * DAY).toISOString().slice(0,10));
            params.set('end', new Date(zoom[1] * DAY).toISOString().slice(0,10));
        }
    };

    function startDay(end, range, first) {
        if (range === 'all') return first;
        const months = parseInt(range) * (range.endsWith('y') ? 12 : 1);
        const d = new Date(end * DAY);
        // Clamp to the last day of the target month when going back from a 29th–31st.
        const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months + 1, 0));
        last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()));
        return last.getTime() / DAY;
    }

    function scale(values, zero) {
        const lo = Math.min(...values), hi = Math.max(...values);
        const increment = hi <= 40 ? 1 : hi <= 400 ? 10 : 100;
        const step = zero ? Math.max(1, Math.ceil(hi / (4 * increment)) * increment)
            : Math.max(5, Math.ceil((hi - lo + 1) / 20) * 5);
        const start = zero ? 0 : Math.max(0, Math.floor(((hi + lo) / 2 - step * 2) / 5) * 5);
        const end = zero ? step * 4 : Math.max(start + step * 4, Math.ceil(hi / 5) * 5);
        return { start, end };
    }

    function controls(options, current, action, label) {
        return `<div class="ee-chart-group" role="group" aria-label="${label}">${Object.entries(options)
            .map(([key, text]) => `<button type="button" data-${action}="${key}" aria-pressed="${key === current}">${text}</button>`)
            .join('')}</div>`;
    }

    // Draw using actual UTC days so gaps between rounds stay proportional.
    function plot(el, draws, series, score, from, to, escape) {
        const w = el.clientWidth, h = el.clientHeight;
        if (!w) return;
        if (!draws.length) {
            el.removeAttribute('tabindex');
            el.removeAttribute('aria-label');
            el.onpointermove = el.onpointerdown = el.onpointerleave = el.onblur = el.onkeydown = null;
            el.innerHTML = '<div class="ee-chart-empty">No draws in this date range.<button type="button" data-period="all">Show all dates</button></div>';
            return;
        }
        const scatter = mode === 'scatter', cutoff = mode === 'score';
        const scores = draws.map(r => r.score);
        if (score !== null) scores.push(score);
        const crs = scale(scores, false);
        const yAxis = cutoff ? crs : scale(draws.map(r => r.invitations), true);
        const xAxis = scatter ? crs : { start: from, end: to };
        const left = cutoff ? 42 : 53, right = w - (scatter ? 14 : 34);
        const top = scatter ? 28 : 16, bottom = h - (scatter ? 48 : 32);
        const x = v => left + (right - left) * (v - xAxis.start) / (xAxis.end - xAxis.start || 1);
        const y = v => bottom - (bottom - top) * (v - yAxis.start) / (yAxis.end - yAxis.start);
        const line = (x1, y1, x2, y2, color = 'var(--line)') =>
            `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${color}" stroke-dasharray="4 4"/>`;
        const label = (x, y, text, anchor = 'middle') =>
            `<text x="${x}" y="${y}" fill="currentColor" text-anchor="${anchor}">${text}</text>`;

        const svg = [];
        for (let i = 0; i <= 4; i++) {
            const v = Math.round(yAxis.start + i * (yAxis.end - yAxis.start) / 4);
            svg.push(line(left, y(v), right, y(v)), label(left - 12, y(v) + 4, format(v), 'end'));
        }
        const ticks = Math.min(xAxis.end - xAxis.start, Math.max(1, Math.floor((right - left) / (scatter ? 65 : 102))));
        for (let i = 0; i <= ticks; i++) {
            const v = Math.round(xAxis.start + i * (xAxis.end - xAxis.start) / (ticks || 1));
            const tickX = scatter ? x(v) : Math.min(w - 38, x(v));
            svg.push(label(tickX, bottom + 23, scatter ? v : dateLabel(v, true)));
        }
        if (scatter) svg.push(label(0, 12, 'Invitations', 'start'), label(w / 2, h - 2, 'CRS cutoff'));
        if (score !== null) {
            svg.push(scatter ? line(x(score), top, x(score), bottom, 'var(--ink)')
                : line(left, y(score), right, y(score), 'var(--ink)'));
        }

        const points = draws.map(row => ({
            row, x: x(scatter ? row.score : row.day), y: y(cutoff ? row.score : row.invitations),
        }));
        const sameDay = new Map();
        if (mode === 'invitations') {
            for (const p of points) {
                if (!sameDay.has(p.row.day)) sameDay.set(p.row.day, []);
                sameDay.get(p.row.day).push(p);
            }
            const days = [...sameDay.keys()];
            days.forEach((day, i) => {
                const gap = Math.min(day - (days[i - 1] ?? -Infinity), (days[i + 1] ?? Infinity) - day);
                const group = sameDay.get(day);
                const width = Math.max(1, Math.min(28, (right - left) / points.length * .6, (x(day + gap) - x(day)) * .8) / group.length);
                group.forEach((p, j) => {
                    p.x += (j - (group.length - 1) / 2) * width;
                    p.width = width;
                });
            });
        }
        for (const { name, color, marker } of series) {
            const group = points.filter(p => p.row.category === name);
            if (!group.length) continue;
            if (cutoff && group.length > 1) {
                const path = group.map(p => `${p.x},${p.y}`).join(' ');
                if (series.length === 1) {
                    svg.push(`<defs><linearGradient id="ee-chart-fill" x2="0" y2="1">
                        <stop stop-color="${color}" stop-opacity=".16"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/>
                        </linearGradient></defs>
                        <polygon points="${group[0].x},${bottom} ${path} ${group.at(-1).x},${bottom}" fill="url(#ee-chart-fill)"/>`);
                }
                svg.push(`<polyline points="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`);
            }
            for (const p of group) {
                if (mode === 'invitations') {
                    const width = p.width;
                    const height = Math.max(bottom - p.y, 1);
                    svg.push(`<rect x="${p.x - width / 2}" y="${bottom - height}" width="${width}" height="${height}" rx="${Math.min(3, width / 4, height / 2)}" fill="${color}" fill-opacity=".82"/>`);
                } else {
                    const dense = points.length > (right - left) / 10;
                    svg.push(`<g transform="translate(${p.x} ${p.y}) scale(${dense ? .7 : 1})" fill="${scatter || dense ? color : 'var(--paper)'}"
                        stroke="${color}" stroke-width="${scatter ? 1 : 2}" opacity="${scatter ? .72 : 1}">${marker}</g>`);
                }
            }
        }
        el.tabIndex = 0;
        el.setAttribute('aria-label', `${modes[mode]}, ${points.length} draws. Use left and right arrows to inspect each draw.`);
        el.innerHTML = `<svg aria-hidden="true">${svg.join('')}
            <path data-crosshair/>
            <circle data-cursor r="7" fill="none" stroke="var(--ink)" opacity="0"/></svg>
            <div class="ee-chart-tooltip" role="status" hidden></div>`;

        const tip = el.querySelector('.ee-chart-tooltip'), cursor = el.querySelector('[data-cursor]');
        const crosshair = el.querySelector('[data-crosshair]');
        let index = -1, tipWidth, tipHeight;
        const hide = () => {
            tip.hidden = true;
            crosshair.removeAttribute('d');
            cursor.setAttribute('opacity', 0);
            index = -1;
        };
        function inspect(i, px = points[i].x, py = points[i].y) {
            // Track continuous pointer motion even between draws. Keyboard navigation
            // uses the selected draw's coordinates instead.
            crosshair.setAttribute('d', `M${left} ${py}H${right}M${px} ${top}V${bottom}`);
            if (index !== i) {
                index = i;
                const { row, x, y } = points[i];
                tip.innerHTML = `#${escape(String(row.id))} · ${dateLabel(row.day)}
                    <strong>${escape(row.category)}</strong>CRS ${row.score} · ${format(row.invitations)} invitations`;
                tip.hidden = false;
                tipWidth = tip.offsetWidth;
                tipHeight = tip.offsetHeight;
                cursor.setAttribute('cx', x);
                cursor.setAttribute('cy', y);
                cursor.setAttribute('opacity', 1);
            }
            const gap = 14;
            const tipX = px + gap + tipWidth <= w ? px + gap : px - gap - tipWidth;
            tip.style.left = Math.max(0, tipX) + 'px';
            tip.style.top = (py < h / 2 ? Math.min(h - tipHeight, py + gap) : Math.max(0, py - tipHeight - gap)) + 'px';
        }
        el.onpointermove = el.onpointerdown = e => {
            const rect = el.getBoundingClientRect();
            const px = e.clientX - rect.left, py = e.clientY - rect.top;
            if (px < left || px > right || py < top || py > bottom) return hide();
            let min = Infinity, best = 0;
            points.forEach((p, i) => {
                const distance = Math.hypot(p.x - px, (p.y - py) * (scatter ? 1 : .08));
                if (distance < min) { min = distance; best = i; }
            });
            inspect(best, px, py);
        };
        el.onblur = hide;
        el.onpointerleave = e => { if (e.pointerType !== 'touch') hide(); };
        el.onkeydown = e => {
            if (e.key === 'Escape') return hide();
            const keys = { ArrowLeft: index === -1 ? -1 : index - 1, ArrowRight: index + 1, Home: 0, End: points.length - 1 };
            if (!Object.hasOwn(keys, e.key)) return;
            e.preventDefault();
            inspect((keys[e.key] + points.length) % points.length);
        };
    }

    window.renderCharts = function renderCharts(root, ctx) {
        observer?.disconnect();
        const { rows, selected, score, range, setRange, color, escape } = ctx;
        const key = JSON.stringify([rows[0].date, selected]);
        const initial = !previousKey;
        if (key !== previousKey) {
            zoom = null;
            hidden.clear();
            previousKey = key;
        }
        if (zoom?.[2] !== range) zoom = null;
        const end = Date.parse(rows[0].date) / DAY;
        const selectedRows = rows.filter(r => selected.includes(r.category)).reverse()
            .map(r => ({ ...r, day: Date.parse(r.date) / DAY }));
        const first = selectedRows[0]?.day ?? end;
        const start = startDay(end, range, Math.min(first, end - 1));
        if (initial) {
            const params = new URLSearchParams(location.search);
            const chart = params.get('chart');
            if (Object.hasOwn(modes, chart)) mode = chart;
            for (const name of params.getAll('hide')) {
                if (selected.includes(name) && hidden.size < selected.length - 1) hidden.add(name);
            }
            const low = Date.parse(params.get('start')) / DAY;
            const high = Date.parse(params.get('end')) / DAY;
            if (Number.isInteger(low) && Number.isInteger(high) && low < high && low >= start && high <= end) {
                zoom = [low, high, range];
            }
        }
        const series = selected.map((name, i) => ({ name, color: color(name), marker: markers[i % markers.length] }));
        const active = series.filter(s => !hidden.has(s.name));
        const showRef = score !== null && mode !== 'invitations';

        root.innerHTML = `<section class="panel ee-chart" aria-label="Draw comparison">
            <div class="ee-chart-top">
                ${controls(modes, mode, 'mode', 'Chart type')}
                ${controls(ranges, range, 'period', 'Date range')}
            </div>
            <div class="ee-chart-legend" role="group" aria-label="Visible series">
                ${series.map(({name, color, marker}, i) => `
                    <button type="button" data-series="${i}" aria-pressed="${!hidden.has(name)}"
                        ${active.length === 1 && !hidden.has(name) ? 'disabled' : ''}>
                        <svg width="14" height="14" aria-hidden="true" viewBox="-7 -7 14 14" fill="${color}" stroke="${color}">
                            ${mode === 'invitations' ? '<rect x="-4" y="-5" width="8" height="10" rx="1"/>' : marker}
                        </svg>${escape(name)}<span></span>
                    </button>`).join('')}
                ${showRef ? `<button type="button" data-mine aria-pressed="${showScore}">
                    <svg width="20" height="10" aria-hidden="true"><path d="M0 5H20" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 3"/></svg>
                    My CRS ${score}</button>` : ''}
            </div>
            <div class="ee-chart-plot" role="group"></div>
            <div class="ee-chart-foot">
                <span class="ee-chart-summary"></span>
                <div class="ee-chart-slider" role="group" aria-label="Zoom date range">
                    <span></span>
                    <input type="range" aria-label="Zoom start date" min="${start}" max="${end}" value="${zoom?.[0] ?? start}">
                    <input type="range" aria-label="Zoom end date" min="${start}" max="${end}" value="${zoom?.[1] ?? end}">
                </div>
                <button type="button" data-reset>Reset view</button>
            </div>
        </section>`;
        const chart = root.firstElementChild;
        const graph = chart.querySelector('.ee-chart-plot');
        const [lower, upper] = chart.querySelectorAll('input');
        const selection = chart.querySelector('.ee-chart-slider span');

        function draw() {
            const from = lower.valueAsNumber, to = upper.valueAsNumber;
            lower.setAttribute('aria-valuetext', dateLabel(from));
            upper.setAttribute('aria-valuetext', dateLabel(to));
            selection.style.left = 100 * (from - start) / (end - start) + '%';
            selection.style.right = 100 * (end - to) / (end - start) + '%';
            const draws = selectedRows.filter(r => !hidden.has(r.category) && r.day >= from && r.day <= to);
            const visible = new Set(draws.map(r => r.category));
            chart.querySelectorAll('[data-series] span').forEach((label, i) => {
                const name = selected[i];
                label.textContent = hidden.has(name) || visible.has(name) ? '' : '(no draws)';
            });
            chart.querySelector('.ee-chart-summary').textContent =
                `${draws.length} ${draws.length === 1 ? 'draw' : 'draws'} · ${dateLabel(from)} – ${dateLabel(to)}`;
            plot(graph, draws, active, showRef && showScore ? score : null, from, to, escape);
        }

        chart.oninput = event => {
            if (event.target === lower) lower.value = Math.min(lower.valueAsNumber, upper.valueAsNumber - 1);
            else upper.value = Math.max(upper.valueAsNumber, lower.valueAsNumber + 1);
            zoom = [lower.valueAsNumber, upper.valueAsNumber, range];
            draw();
        };

        chart.onclick = event => {
            const button = event.target.closest('button');
            if (!button) return;
            const data = button.dataset;
            const focusIndex = [...chart.querySelectorAll('button')].indexOf(button);
            if (data.mode) mode = data.mode;
            if (data.period) {
                zoom = null;
                if (data.period !== range) {
                    setRange(data.period);
                    root.querySelector(`[data-period="${data.period}"]`)?.focus({ preventScroll: true });
                    return;
                }
            }
            if ('series' in data) {
                const name = selected[data.series];
                if (hidden.has(name)) hidden.delete(name);
                else if (active.length > 1) hidden.add(name);
            }
            if ('mine' in data) showScore = !showScore;
            if ('reset' in data) {
                hidden.clear();
                showScore = true;
                zoom = null;
            }
            renderCharts(root, ctx);
            root.querySelectorAll('button')[focusIndex]?.focus({ preventScroll: true });
        };

        // The observer also fires once on attachment. Avoid clearing a hover
        // that started just after switching chart types.
        let width = graph.clientWidth, height = graph.clientHeight;
        draw();
        observer = new ResizeObserver((entries, current) => {
            if (!chart.isConnected) current.disconnect();
            else if (width !== graph.clientWidth || height !== graph.clientHeight) {
                width = graph.clientWidth;
                height = graph.clientHeight;
                draw();
            }
        });
        observer.observe(graph);
    };
})();
