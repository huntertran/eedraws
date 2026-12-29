// The draw archive works across the full feed, independent of the comparison period.
(() => {
    'use strict';

    const pageSize = 12;
    const columns = [
        ['id', 'Draw'],
        ['date', 'Date'],
        ['category', 'Category'],
        ['invitations', 'Invitations'],
        ['score', 'CRS cutoff']
    ];
    const dateFormat = new Intl.DateTimeFormat('en-US', {
        year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
    });
    const numberFormat = new Intl.NumberFormat('en-CA');
    const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
    const asc = 'ascending';
    const desc = 'descending';

    function csvField(value) {
        // Quoting alone does not prevent spreadsheet formulas in text fields.
        const cell = String(value ?? '').replace(/^\s*[=+@-]/, "'$&");
        return '"' + cell.replaceAll('"', '""') + '"';
    }

    function exportCSV(matches) {
        const lines = [
            [...columns.map(([, label]) => label), 'IRCC category'].join(','),
            ...matches.map(row => [...columns.map(([key]) => row[key]), row.raw.drawName].map(csvField).join(','))
        ];
        const csv = new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(csv);
        link.download = 'express-entry-draws.csv';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    window.renderHistory = function renderHistory(root, ctx) {
        const { rows, selected, escape: esc, historyParams: params } = ctx;
        const categories = [...new Set(rows.map(row => row.category))].sort(collator.compare);
        const categoryOptions = categories.map(name => `<option>${esc(name)}</option>`).join('');
        const header = columns.map(([key, name]) =>
            `<th scope="col" aria-label="${name}"><button type="button" data-hsort="${key}">${name}<span aria-hidden="true"></span></button></th>`
        ).join('');
        const sortOptions = columns.map(([key, name]) => `<option value="${key}">${name}</option>`).join('');
        root.innerHTML = `
            <section class="panel dh-panel" aria-label="Draw archive">
                <div class="dh-filters">
                    <label>Search draws
                        <input type="search" name="h_q" placeholder="Draw number, category or CRS" maxlength="100">
                    </label>
                    <label>Category
                        <select name="h_category">
                            <option value="">All categories</option>
                            <option value="@tracked">Tracked categories</option>
                            ${categoryOptions}
                        </select>
                    </label>
                    <label>From<input type="date" name="h_from"></label>
                    <label>To<input type="date" name="h_to"></label>
                </div>
                <div class="dh-mobile-sort">
                    <label>Sort by<select name="h_sort">${sortOptions}</select></label>
                    <label>Order<select name="h_order">
                        <option value="${desc}">Descending</option>
                        <option value="${asc}">Ascending</option>
                    </select></label>
                </div>
                <div class="dh-actions">
                    <span class="dh-count" role="status"></span>
                    <button type="button" class="dh-reset">Reset</button>
                    <button type="button" class="dh-export" title="Download all matching draws">
                        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
                        </svg>
                        Export CSV
                    </button>
                </div>
                <table aria-label="Express Entry draws" role="table">
                    <thead role="rowgroup"><tr role="row">${header}</tr></thead>
                    <tbody role="rowgroup"></tbody>
                </table>
                <p class="dh-empty"></p>
                <div class="dh-pagination" role="group" aria-label="Draw pages">
                    <button type="button" class="dh-prev">← Previous</button>
                    <span></span>
                    <button type="button" class="dh-next">Next →</button>
                </div>
            </section>`;

        const find = selector => root.querySelector(selector);
        const query = find('[name=h_q]');
        const category = find('[name=h_category]');
        const from = find('[name=h_from]');
        const to = find('[name=h_to]');
        const sort = find('[name=h_sort]');
        const order = find('[name=h_order]');
        const controls = [query, category, from, to, sort, order];
        const sortButtons = root.querySelectorAll('[data-hsort]');
        const defaults = { h_sort: 'date', h_order: desc };
        let page = Math.max(1, parseInt(params.get('h_page'), 10) || 1);
        let matches = [];

        function initialize(state) {
            for (const field of controls) {
                field.value = (state.get(field.name) || '').slice(0, field === query ? 100 : 300);
                if (!field.value) field.value = defaults[field.name] || '';
            }
        }

        function saveFilters() {
            const current = new URLSearchParams();
            for (const field of controls) {
                if (field.value && field.value !== defaults[field.name]) current.set(field.name, field.value);
            }
            if (page > 1) current.set('h_page', page);
            ctx.setHistoryParams(current);
        }

        function rowMarkup(row) {
            const date = dateFormat.format(new Date(row.date + 'T00:00:00Z'));
            return `<tr role="row">
                <td role="cell">#${esc(String(row.id))}</td>
                <td role="cell">${date}</td>
                <td role="cell"><span class="dh-category" title="${esc(row.raw.drawName)}"><i aria-hidden="true" style="background:${ctx.color(row.category)}"></i>${esc(row.category)}</span></td>
                <td role="cell"><span class="dh-field" aria-hidden="true">Invitations</span>${numberFormat.format(row.invitations)}</td>
                <td role="cell"><span class="dh-field" aria-hidden="true">CRS cutoff</span><strong>${numberFormat.format(row.score)}</strong></td>
            </tr>`;
        }

        function renderPage() {
            const total = matches.length;
            const pages = Math.ceil(total / pageSize);
            page = Math.max(1, Math.min(page, pages));
            const start = (page - 1) * pageSize;
            const end = Math.min(start + pageSize, total);
            find('tbody').innerHTML = matches.slice(start, end).map(rowMarkup).join('');
            find('.dh-count').textContent = total ? `${start + 1}–${end} of ${total} ${total === 1 ? 'draw' : 'draws'}` : '0 draws';
            find('.dh-export').disabled = !total;
            find('.dh-empty').hidden = !!total;
            find('.dh-empty').textContent = from.value && to.value && from.value > to.value
                ? 'Choose a start date on or before the end date.'
                : 'No matching draws. Try a different search or reset the filters.';
            find('.dh-pagination').hidden = pages <= 1;
            find('.dh-pagination span').textContent = `Page ${page} of ${pages}`;
            find('.dh-prev').disabled = page <= 1;
            find('.dh-next').disabled = page >= pages;
            saveFilters();
        }

        function filter(firstPage = true) {
            if (firstPage) page = 1;
            const text = query.value.trim().toLowerCase();
            const key = sort.value;
            const direction = order.value === asc ? 1 : -1;
            matches = rows.filter(row => {
                if (category.value === '@tracked' && !selected.includes(row.category)) return false;
                if (category.value && category.value !== '@tracked' && row.category !== category.value) return false;
                if (from.value && row.date < from.value || to.value && row.date > to.value) return false;
                if (text.startsWith('#')) return text.slice(1) === String(row.id).toLowerCase();
                return !text || [row.category, row.raw.drawName, row.id, row.score, row.date].some(value =>
                    String(value).toLowerCase().includes(text));
            }).sort((a, b) => direction * collator.compare(a[key], b[key]));

            for (const button of sortButtons) {
                const active = button.dataset.hsort === key;
                if (active) button.parentElement.setAttribute('aria-sort', order.value);
                else button.parentElement.removeAttribute('aria-sort');
                button.querySelector('span').textContent = active ? (direction === 1 ? '↑' : '↓') : '↕';
            }
            renderPage();
        }

        function move(delta) {
            page += delta;
            renderPage();
            const nextFocus = find(delta > 0 ? '.dh-next' : '.dh-prev');
            if (nextFocus.disabled) find(delta > 0 ? '.dh-prev' : '.dh-next').focus({ preventScroll: true });
            find('.dh-actions').scrollIntoView({ block: 'start' });
        }

        for (const button of sortButtons) {
            button.addEventListener('click', () => {
                const key = button.dataset.hsort;
                order.value = key === sort.value ? (order.value === asc ? desc : asc) : (key === 'category' ? asc : desc);
                sort.value = key;
                filter();
            });
        }
        for (const field of controls) field.addEventListener(field === query ? 'input' : 'change', () => filter());
        find('.dh-reset').onclick = () => {
            initialize(new URLSearchParams());
            filter();
        };
        find('.dh-prev').onclick = () => move(-1);
        find('.dh-next').onclick = () => move(1);
        find('.dh-export').onclick = () => exportCSV(matches);
        initialize(params);
        filter(false);
    };
})();
