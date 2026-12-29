const test = require('node:test');
const assert = require('node:assert/strict');
const data = require('../data.js');
const sample = require('../assets/sample_data.json');

test('retains every historical draw, including numbered suffixes', () => {
    const rows = data.normalize(sample);
    assert.equal(rows.length, 306);
    assert.equal(rows[0].date, '2024-07-18');
    assert.equal(rows[0].score, 400);
    assert.equal(rows[0].invitations, 1800);
    assert.deepEqual(rows.filter(r => r.id.startsWith('91')).map(r => r.id), ['91b', '91a']);
});

test('groups versions while preserving the original IRCC name and separate categories', () => {
    const names = ['French-Language proficiency 2026-Version 2', 'French language proficiency (Version 1)',
        'Healthcare occupations (Version 1)', 'Healthcare and Social Services Occupations, 2026-Version 3'];
    const rows = data.normalize({rounds:names.map(drawName => ({...sample.rounds[0],drawName}))});
    assert.equal(rows[0].category,rows[1].category);
    assert.notEqual(rows[2].category,rows[3].category);
    assert.deepEqual(rows.map(r => r.raw.drawName),names);
});

test('chooses available categories and ignores stale or duplicate preferences', () => {
    assert.deepEqual(data.selection(['A','B','C','D'],null),['A','B','C']);
    assert.deepEqual(data.selection(['A','B'],['old','B','B']),['B']);
    assert.deepEqual(data.selection(['A'],['old']),['A']);
});

test('distribution bands exclude nested ranges and zero placeholders', () => {
    const rows = data.normalize(sample);
    const pool = data.summary(rows);
    assert.equal(pool.total,215735);
    assert.equal(pool.bands.reduce((a,b) => a+b.value,0),pool.total);
    assert.equal(data.summary([rows.at(-1)]),null);
});

test('invalid feed cannot replace the saved copy', () => {
    assert.throws(() => data.normalize({}));
    assert.throws(() => data.normalize({rounds:[]}));
    const valid = sample.rounds[0];
    const rows = data.normalize({rounds:[null,{...valid,drawDate:'2024-02-31'},
        {...valid,drawCRS:''},{...valid,drawSize:'N/A'},valid]});
    assert.equal(rows.length,1);
});
