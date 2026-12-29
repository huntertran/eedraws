(() => {
    'use strict';

    const $ = selector => document.querySelector(selector);
    const screen = $('#screen'), editor = $('#editor');
    const url = 'https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json';
    const params = new URLSearchParams(location.search);
    const pages = {overview:'Overview', compare:'Compare', pool:'Candidate pool', history:'Draw history'};
    const ranges = ['3m','6m','1y','2y','all'];
    const read = key => {
        try { return JSON.parse(localStorage.getItem('ee.' + key)); } catch { return null; }
    };
    function save(key, value) {
        try { localStorage.setItem('ee.' + key, JSON.stringify(value)); }
        catch { if (key !== 'cache') toast('Storage unavailable. Changes will last for this visit.'); }
    }
    const stored = read('score');
    let score = Number.isInteger(stored) && stored >= 0 && stored <= 1200 ? stored : null;
    let dark = typeof read('dark') === 'boolean' ? read('dark') : matchMedia('(prefers-color-scheme: dark)').matches;
    let rows = [], categories = [], selected = [], asOf, timer;
    let range = [params.get('range'), read('range'), '1y'].find(r => ranges.includes(r));
    let historyParams = new URLSearchParams([...params].filter(([k]) => k.startsWith('h_')));
    const page = () => Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
    const escape = value => String(value).replace(/[<>&"']/g, c => ({
        '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;'
    })[c]);
    const number = n => n.toLocaleString('en-CA');
    const date = (iso, short = false) => new Date(iso).toLocaleDateString('en-US', {
        timeZone:'UTC', day:'numeric', month:short ? 'short' : 'long', year:'numeric'
    });
    const icon = path => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    const arrow = icon('<path d="M4 12h16m-6-6 6 6-6 6"/>');
    const colorOrder = [
        'Researchers with Canadian Work Experience', 'French language proficiency',
        'Skilled Military Recruits', 'Canadian Experience Class', 'Provincial Nominee Program',
        'STEM occupations', 'Transport occupations', 'Trade occupations',
        'Senior managers with Canadian Work Experience', 'Healthcare and social services occupations',
        'Physicians with Canadian Work Experience', 'Education occupations', 'Healthcare occupations',
        'General', 'Agriculture and agri-food occupations', 'No Program Specified',
        'Federal Skilled Worker', 'Federal Skilled Trades'
    ];
    const palettes = [
        ['#195ed8','#008677','#924ac5','#c24d18','#b12a6a','#266778','#9a6c02','#495ab1','#507702','#963f3e','#846019','#2f5b87','#23704d','#a13491','#8d562b','#595e71','#8856a7','#00788c'],
        ['#7eb5ff','#4edbc1','#c69eff','#ff9965','#ff84b2','#7ad2e8','#fbd069','#a7b1ff','#bde471','#ff928c','#ffe0a3','#a0d9ff','#70e89e','#e892d6','#e8ac83','#becee5','#dbbbf7','#61cddb']
    ];
    // Assign by category, independently of which series are toggled on the chart.
    const color = name => {
        const palette = palettes[Number(dark)];
        const i = colorOrder.indexOf(name);
        return i === -1 ? 'hsl(' + (categories.indexOf(name)*137 % 360) + ' 65% ' + (dark ? 72 : 37) + '%)' : palette[i];
    };

    function toast(text) {
        $('#toast').textContent = text;
        clearTimeout(timer);
        timer = setTimeout(() => $('#toast').textContent = '', 3800);
    }

    function theme() {
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
        $('#theme').innerHTML = icon(dark ?
            '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>' :
            '<path d="M21 13A9 9 0 1 1 11 3a7.5 7.5 0 0 0 10 10Z"/>');
        const label = dark ? 'Use light mode' : 'Use dark mode';
        $('#theme').title = label;
        $('#theme').setAttribute('aria-label',label);
    }

    function hero() {
        const [latest, prev] = rows.filter(r => r.category === rows[0].category);
        function metric(title, key) {
            const diff = prev && latest[key] - prev[key];
            const change = !prev ? '' : diff === 0 ? 'Same' :
                (diff > 0 ? '↑ ' : '↓ ') + number(Math.abs(diff));
            return `<div><dt>${title}</dt><dd>${number(latest[key])}${prev ? `<span>${change}</span>` : ''}</dd></div>`;
        }
        const days = Math.floor((Date.parse(asOf)-Date.parse(latest.date))/86400000);
        return `<section class="hero">
            <div class="hero-meta"><strong>Latest draw #${escape(latest.id)}</strong><span>${date(latest.date)}</span></div>
            <h1>${escape(latest.category)}</h1>
            <dl>${metric('CRS cutoff','score')}${metric('Invitations issued','invitations')}</dl>
            <p>${prev ? `Compared with draw #${escape(prev.id)} on ${date(prev.date,true)}` :
                'First recorded draw in this category'}${days > 0 ? ` · ${days} day${days===1?'':'s'} ago` : ''}</p>
        </section>`;
    }

    function tracker() {
        return `<div class="tracker">${selected.map(category => {
            const [r,prev] = rows.filter(item => item.category === category);
            const gap = score === null ? null : score - r.score;
            const status = gap === null ? (prev ? `Previous cutoff ${prev.score}` : 'First draw') :
                gap === 0 ? 'Your score matches' : `You’re ${Math.abs(gap)} ${gap>0?'above':'below'}`;
            return `<article class="panel tracked">
                <h3><i style="background:${color(category)}"></i>${escape(category)}</h3>
                <div class="tracked-score"><strong>${r.score}</strong> CRS
                    <span class="${gap!==null?'personal':''}">${status}</span></div>
                <p>${date(r.date,true)} · ${number(r.invitations)} invitations</p>
            </article>`;
        }).join('')}</div>`;
    }

    function tools(title, tag = 'h1', track = true) {
        return `<div class="section-title"><${tag}>${title}</${tag}>
            <div class="actions">
                <button class="control" data-edit="score">
                    ${icon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>')}
                    ${score === null ? 'Add my CRS' : 'My CRS · '+score}
                </button>
                ${track ? `<button class="control primary" data-edit="categories">
                    ${icon('<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>')}
                    Categories · ${selected.length}
                </button>` : ''}
            </div></div>`;
    }

    function poolSummary() {
        const pool = DrawData.summary(rows);
        if (!pool) return '<section class="panel"><h2>Candidate pool</h2><p>No pool snapshot available.</p></section>';
        const max = Math.max(1,...pool.bands.map(b => b.value));
        return `<section class="panel pool-mini">
            <h2><a href="#pool">Candidate pool ${arrow}</a></h2>
            <p><b>${number(pool.total)}</b> candidates</p>
            <div class="pool-axis"><span>CRS range</span><span>Candidates</span></div>
            ${pool.bands.map(b => {
                const [min, high] = b.label.split('–').map(Number);
                const mine = score !== null && score >= min && score <= high;
                return `<div class="band${mine?' mine':''}"><span>${b.label}${mine?' ✦':''}</span>
                    <span class="bar"><i style="width:${b.value/max*100}%"></i></span><b>${number(b.value)}</b></div>`;
            }).join('')}
            <p class="pool-note">${score!==null?'✦ Your band · ':''}${escape(pool.date)}</p>
        </section>`;
    }

    function context() {
        return {rows, selected, score, range, color, escape, dark, asOf, historyParams,
            setRange(value) {
                range = value;
                save('range',value);
                window.renderCharts($('#charts'), context());
            },
            setHistoryParams(value) { historyParams = new URLSearchParams(value); }
        };
    }

    function render() {
        const view = page();
        document.title = pages[view] + ' · Express Entry Draws';
        for (const a of document.querySelectorAll('nav a')) {
            if (a.hash === '#' + view) a.setAttribute('aria-current','page');
            else a.removeAttribute('aria-current');
        }
        if (!rows.length) return;
        const ctx = context();
        if (view === 'overview') {
            screen.innerHTML = hero() + tools('My tracker','h2') + tracker() +
                `<div class="insights"><div id="charts"></div>${poolSummary()}</div>
                <div class="more-links"><a href="#compare">Explore draw frequency ${arrow}</a>
                <a href="#history">All ${rows.length} draws ${arrow}</a></div>`;
            window.renderCharts($('#charts'),ctx);
        } else if (view === 'compare') {
            screen.innerHTML = tools('Compare draws') + '<div id="charts"></div><div id="frequency"></div>';
            window.renderCharts($('#charts'),ctx);
            window.renderFrequency($('#frequency'),ctx);
        } else if (view === 'pool') {
            screen.innerHTML = tools('Candidate pool','h1',false) + '<div id="pool-detail"></div>';
            window.renderPool($('#pool-detail'),ctx);
        } else {
            screen.innerHTML = '<div class="section-title"><h1>Draw history</h1></div><div id="archive"></div>';
            window.renderHistory($('#archive'),ctx);
        }
        screen.setAttribute('aria-busy','false');
    }

    function openDialog(title, content) {
        editor.innerHTML = `<div class="editor-head"><h2 id="editor-title">${title}</h2>
            <button class="control icon-btn" aria-label="Close" data-close>${icon('<path d="m6 6 12 12M18 6 6 18"/>')}</button>
            </div>${content}`;
        editor.querySelector('[data-close]').onclick = () => editor.close();
        editor.showModal();
    }

    function update(kind,value) {
        if (kind === 'score') score = value;
        else selected = value;
        save(kind,value);
        editor.close();
        render();
        $(`[data-edit="${kind}"]`).focus({preventScroll:true});
    }

    function editScore() {
        openDialog('My CRS score', `<form id="score-form">
            <label for="my-score">Comprehensive Ranking System score (0–1200)</label>
            <input autofocus id="my-score" type="number" inputmode="numeric" min="0" max="1200" step="1" required value="${score??''}">
            <p>Compare your score with past cutoffs and the candidate pool. Your score stays in this browser and is excluded from shared links.</p>
            <div class="editor-actions">${score!==null?'<button type="button" id="clear-score">Remove score</button>':''}
            <button class="control primary">Save score</button></div></form>`);
        $('#score-form').onsubmit = e => {
            e.preventDefault();
            update('score',$('#my-score').valueAsNumber);
        };
        if ($('#clear-score')) $('#clear-score').onclick = () => update('score',null);
    }

    function editCategories() {
        openDialog('Track categories', `<form id="category-form">
            <p>Choose one or more categories to compare. Cutoffs are from each category’s latest draw.</p>
            <input autofocus type="search" placeholder="Find a category" aria-label="Find a category" id="find">
            <div id="choices">${categories.map((name,i) => `<label>
                <input type="checkbox" value="${i}" ${selected.includes(name)?'checked':''}>
                <span>${escape(name)}</span><b>${rows.find(r=>r.category===name).score}</b></label>`).join('')}
                <p hidden id="no-results">No matching categories</p></div>
            <div class="editor-actions"><button type="button" id="clear-selection">Clear all</button>
            <button class="control primary" id="apply"></button></div></form>`);
        const boxes = [...editor.querySelectorAll('[type=checkbox]')];
        const checked = () => boxes.filter(b => b.checked).map(b => categories[b.value]);
        const count = () => {
            const n = checked().length;
            $('#apply').disabled = !n;
            $('#apply').textContent = n ? 'Apply (' + n + ')' : 'Select a category';
        };
        $('#find').oninput = e => {
            const term = e.target.value.toLowerCase().trim();
            boxes.forEach(b => {
                const name = categories[b.value].toLowerCase();
                const initials = name.split(' ').map(part => part[0]).join('');
                b.parentElement.hidden = !name.includes(term) && initials !== term;
            });
            $('#no-results').hidden = boxes.some(b => !b.parentElement.hidden);
        };
        $('#category-form').onchange = count;
        $('#clear-selection').onclick = () => { boxes.forEach(b => b.checked = false); count(); };
        $('#category-form').onsubmit = e => { e.preventDefault(); if (checked().length) update('categories',checked()); };
        count();
    }

    async function share() {
        const link = new URL(location.href);
        link.search = '';
        link.hash = page();
        selected.forEach(name => link.searchParams.append('category',name));
        link.searchParams.set('range',range);
        if ($('#charts')) window.addChartParams(link.searchParams);
        if (page() === 'history') {
            for (const [key,value] of historyParams) if (key.startsWith('h_')) link.searchParams.set(key,value);
        }
        try {
            if (link.protocol === 'file:') throw Error('Local file');
            await navigator.clipboard.writeText(link.href);
            toast('Filter link copied. Your personal CRS score is excluded.');
        } catch {
            openDialog('Share filters',`<label for="link">Copy this link without your personal CRS score</label>
                <input id="link" readonly value="${escape(link.href)}">
                ${link.protocol==='file:'?'<p>This local link only works on this device.</p>':''}`);
            $('#link').select();
        }
    }

    async function request(path) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
            const response = await fetch(path,{signal:controller.signal,cache:'no-cache'});
            if (!response.ok) throw Error('HTTP '+response.status);
            const raw = await response.json();
            const normalized = DrawData.normalize(raw);
            if (path === url) save('cache',raw);
            return normalized;
        } finally { clearTimeout(timeout); }
    }

    async function load() {
        $('#notice').textContent = '';
        screen.setAttribute('aria-busy','true');
        screen.innerHTML = '<div class="loading" role="status">Loading IRCC draws…</div>';
        $('#share').disabled = true;
        let fallback;
        try { rows = await request(url); }
        catch {
            try {
                rows = DrawData.normalize(read('cache'));
                fallback = 'Last saved IRCC data';
            } catch {
                try {
                    rows = await request('assets/sample_data.json');
                    fallback = 'Historical sample';
                } catch { rows = []; }
            }
        }
        if (!rows.length) {
            screen.innerHTML = '<section class="panel failure" role="alert"><h1>Draws unavailable</h1><p>Couldn’t load IRCC or a saved copy. Check your connection and try again.</p><button class="control primary" data-retry>Retry</button></section>';
            screen.setAttribute('aria-busy','false');
            return;
        }
        asOf = fallback === 'Historical sample' ? rows[0].date : new Date().toLocaleDateString('sv-SE',{timeZone:'America/Toronto'});
        categories = [...new Set(rows.map(r => r.category))];
        const wanted = selected.length ? selected : params.has('category') ? params.getAll('category') : read('categories');
        selected = DrawData.selection(categories,wanted);
        if (fallback) {
            $('#notice').innerHTML = `<div>IRCC unavailable. ${fallback} through ${date(rows[0].date)}. <button data-retry>Retry</button></div>`;
        }
        $('#source-date').textContent = ' · Draws through ' + date(rows[0].date);
        $('#share').disabled = false;
        render();
    }

    $('#theme').onclick = () => { dark = !dark; theme(); save('dark',dark); render(); };
    $('#share').onclick = share;
    $('#content').addEventListener('click',e => {
        const button = e.target.closest('button');
        if (!button) return;
        if (button.dataset.edit === 'score') editScore();
        if (button.dataset.edit === 'categories') editCategories();
        if (button.hasAttribute('data-retry')) load();
    });
    $('.skip').onclick = e => {
        e.preventDefault();
        $('#content').focus();
    };
    addEventListener('hashchange',() => {
        render();
        window.scrollTo(0,0);
        $('#content').focus({preventScroll:true});
    });
    theme();
    load();
})();
