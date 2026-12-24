import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appliedRules, askedAnswers, holds, parseDefinition, problem, problems, readAnswers, starterForm, visibleFields, type Field, type FormDefinition } from '../src/lib/applications/form.ts';

const facts = { discordDays: 400, attempt: 1 };
const fieldOf = (form: FormDefinition, id: string): Field => form.pages.flatMap((p) => p.fields).find((f) => f.id === id)!;
const broken = (change: (f: any) => void): string[] => {
	const form = structuredClone(starterForm());
	change(form);
	const parsed = parseDefinition(form);
	return parsed.ok ? [] : parsed.faults.map((f) => `${f.at}${f.n ?? ''}${f.m === undefined ? '' : `.${f.m}`} ${f.key}`);
};

test('the starter form is valid and survives a round trip', () => {
	const parsed = parseDefinition(JSON.parse(JSON.stringify(starterForm())));
	assert.ok(parsed.ok);
	assert.deepEqual(parsed.form, starterForm());
});

test('a question with a condition is asked only when it applies', () => {
	const form = starterForm();
	const ids = (answers: any) => visibleFields(form, answers, facts).map((f) => f.id);
	assert.ok(!ids({ before: 'no' }).includes('servers'));
	assert.ok(ids({ before: 'yes' }).includes('servers'));
	assert.ok(!ids({}).includes('servers'));
});

test('answers to questions that are no longer asked are dropped and never required', () => {
	const form = starterForm();
	assert.deepEqual(askedAnswers(form, { before: 'no', servers: 'old answer' }, facts), { before: 'no' });
	assert.equal(problems(form, { before: 'no' }, facts).servers, undefined);
	assert.deepEqual(problems(form, { before: 'yes' }, facts).servers, { key: 'required' });
});

test('a hidden question can not open the next one', () => {
	const form = starterForm();
	form.pages[1].fields.push({ ...fieldOf(form, 'servers'), id: 'chain', showIf: { field: 'servers', op: 'answered', value: '' } });
	assert.ok(!visibleFields(form, { before: 'no', servers: 'left over' }, facts).some((f) => f.id === 'chain'));
	assert.ok(visibleFields(form, { before: 'yes', servers: 'one' }, facts).some((f) => f.id === 'chain'));
});

test('every comparison', () => {
	const when = (op: any, value: string, answer: any) => holds({ field: 'x', op, value }, answer === undefined ? {} : { x: answer }, facts);
	assert.equal(when('is', 'YES', ' yes '), true);
	assert.equal(when('is', 'b', ['a', 'b']), true);
	assert.equal(when('is', 'true', true), true);
	assert.equal(when('is', 'false', undefined), true);
	assert.equal(when('isNot', 'a', 'b'), true);
	assert.equal(when('atLeast', '16', 16), true);
	assert.equal(when('below', '16', 15), true);
	assert.equal(when('below', '16', undefined), false, 'no answer is not "below"');
	assert.equal(when('answered', '', 0), true, '0 is an answer');
	assert.equal(when('notAnswered', '', '  '), true);
	assert.equal(holds({ field: '@discord-days', op: 'below', value: '30' }, {}, { discordDays: 3, attempt: 1 }), true);
	assert.equal(holds({ field: '@attempt', op: 'atLeast', value: '2' }, {}, { discordDays: 3, attempt: 2 }), true);
});

test('each kind of question checks its answer', () => {
	const f = (type: Field['type'], more: Partial<Field> = {}): Field => ({ id: 'x', type, label: { en: 'x', de: 'x' }, help: { en: '', de: '' }, required: true, min: null, max: null, multiple: false, options: [{ id: 'a', label: { en: 'a', de: 'a' } }, { id: 'b', label: { en: 'b', de: 'b' } }], showIf: null, ...more });
	const bad = (field: Field, value: any) => problem(field, value)?.key ?? null;
	assert.equal(bad(f('short'), ''), 'required');
	assert.equal(bad(f('short', { required: false }), ''), null);
	assert.equal(bad(f('short', { min: 3 }), 'ab'), 'too-short');
	assert.equal(bad(f('short'), 'x'.repeat(201)), 'too-long');
	assert.equal(bad(f('long', { max: 3 }), '😀😀😀'), null, 'an emoji counts once');
	assert.equal(bad(f('number'), 'abc'), 'not-a-number');
	assert.equal(bad(f('number', { min: 5 }), 4), 'too-small');
	assert.equal(bad(f('number', { max: 5 }), 6), 'too-big');
	assert.equal(bad(f('choice'), 'c'), 'bad-choice');
	assert.equal(bad(f('choice'), ['a', 'b']), 'bad-choice');
	assert.equal(bad(f('choice', { multiple: true }), ['a', 'a']), 'bad-choice');
	assert.equal(bad(f('choice', { multiple: true, max: 1 }), ['a', 'b']), 'too-many');
	assert.equal(bad(f('choice', { multiple: true, min: 2 }), ['a']), 'too-few');
	assert.equal(bad(f('checkbox'), false), 'required');
	assert.equal(bad(f('date'), '2026-02-30'), 'bad-date');
	assert.equal(bad(f('date'), '2026-02-28'), null);
	assert.equal(bad(f('minecraft'), 'no spaces'), 'bad-name');
	assert.equal(bad(f('images', { max: 1 }), ['1', '2']), 'too-many');
});

test('rules look only at questions that were asked', () => {
	const form = starterForm();
	form.rules = [{ id: 'r', when: { field: 'servers', op: 'is', value: 'griefers' }, action: 'stop', text: { en: 'x', de: 'x' } }];
	assert.equal(appliedRules(form, { before: 'no', servers: 'griefers' }, facts, 'stop').length, 0);
	assert.equal(appliedRules(form, { before: 'yes', servers: 'griefers' }, facts, 'stop').length, 1);
	assert.equal(appliedRules(form, { before: 'yes', servers: 'griefers' }, facts, 'flag').length, 0);
});

test('a submitted page is read by type', () => {
	const form = starterForm();
	const data = new FormData();
	data.set('a.age', '17,5'); data.set('a.agree', 'on'); data.set('a.plans', 'a\r\nb'); data.set('a.minecraft', ' Lunevik '); data.append('a.builds', 'one'); data.append('a.builds', '');
	const read = readAnswers(['age', 'agree', 'plans', 'minecraft', 'builds', 'before'].map((id) => fieldOf(form, id)), data);
	assert.deepEqual(read, { age: 17.5, agree: true, plans: 'a\nb', minecraft: 'Lunevik', builds: ['one'], before: '' });
});

test('a damaged definition is refused, with every place and reason', () => {
	assert.equal(parseDefinition(null).ok, false);
	const cases: [(f: any) => void, string][] = [
		[(f) => { f.pages = []; }, 'form no-pages'], [(f) => { f.pages[0].fields[1].id = 'minecraft'; }, 'question2 id-twice'], [(f) => { f.pages[0].fields[1].showIf = { field: 'plans', op: 'answered', value: '' }; }, 'question2 not-earlier'],
		[(f) => { f.pages[1].fields[1].options.pop(); }, 'question4 few-choices'], [(f) => { f.pages[1].fields[1].options[1].label = {}; }, 'choice4.2 no-text'], [(f) => { f.votes.accept = 0; }, 'votesAccept bad-number'],
		[(f) => { f.roleId = 'abc'; }, 'role bad-role'], [(f) => { f.pages[0].fields[0].required = false; }, 'form whitelist-name'], [(f) => { f.rules[0].when.value = 'soon'; }, 'rule1 needs-number'],
		[(f) => { f.title = { en: '', de: ' ' }; }, 'title no-text'], [(f) => { f.pages[0].fields[1].min = 200; }, 'question2 min-above-max'], [(f) => { f.pages[2].fields = []; }, 'page3 no-questions'],
		[(f) => { f.pages[1].id = 'about'; }, 'pages id-twice'], [(f) => { f.reasons[1].id = 'little'; }, 'reasons id-twice'], [(f) => { f.pages[1].fields[0].id = 'Not/ok'; }, 'question3 bad-id'], [(f) => { f.rules[0].action = 'ban'; }, 'rule1 bad-action']
	];
	for (const [change, fault] of cases) assert.ok(broken(change).includes(fault), `${fault}, got ${broken(change).join('; ')}`);
});
test('the age question says why it is asked', () => {
	assert.match(fieldOf(starterForm(), 'age').help.en, /many players are 16 to 20/);
	assert.ok(fieldOf(starterForm(), 'age').help.de);
});
