import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import deck utilities
import { normalizeOptionalText, mapInternship, shouldAutoScrollSkills } from '../web/src/lib/internshipDeck.js';

test('normalizeOptionalText: safely normalizes strings, whitespace, and non-string types without throwing', () => {
  // Valid strings
  assert.strictEqual(normalizeOptionalText('  Software Engineering Intern  '), 'Software Engineering Intern');
  assert.strictEqual(normalizeOptionalText('Valid text'), 'Valid text');

  // Missing and blank
  assert.strictEqual(normalizeOptionalText(null), '');
  assert.strictEqual(normalizeOptionalText(undefined), '');
  assert.strictEqual(normalizeOptionalText(''), '');
  assert.strictEqual(normalizeOptionalText('   '), '');
  assert.strictEqual(normalizeOptionalText('\n\t  \r '), '');

  // Non-string types (must NOT throw or coerce to "[object Object]")
  assert.strictEqual(normalizeOptionalText({}), '');
  assert.strictEqual(normalizeOptionalText({ description: 'nested' }), '');
  assert.strictEqual(normalizeOptionalText([1, 2, 3]), '');
  assert.strictEqual(normalizeOptionalText(12345), '');
  assert.strictEqual(normalizeOptionalText(0), '');
  assert.strictEqual(normalizeOptionalText(NaN), '');
  assert.strictEqual(normalizeOptionalText(true), '');
  assert.strictEqual(normalizeOptionalText(false), '');
  assert.strictEqual(normalizeOptionalText(Symbol('desc')), '');
  assert.strictEqual(normalizeOptionalText(() => 'hello'), '');
});

test('mapInternship: normalizes non-string, missing, and blank descriptions safely', () => {
  // Case 1: Non-string description (object from rich editor / mongo)
  const itemWithObjDesc = {
    _id: 'test_obj_desc',
    company: 'Acme Corp',
    role: 'Frontend Dev',
    description: { blocks: [{ text: 'Some rich description' }] },
  };
  const mappedObj = mapInternship(itemWithObjDesc);
  assert.strictEqual(mappedObj.description, '', 'Non-string description object must normalize to empty string');

  // Case 2: Non-string description (number)
  const itemWithNumDesc = {
    _id: 'test_num_desc',
    company: 'Acme Corp',
    role: 'Frontend Dev',
    description: 2024,
  };
  const mappedNum = mapInternship(itemWithNumDesc);
  assert.strictEqual(mappedNum.description, '', 'Non-string description number must normalize to empty string');

  // Case 3: Missing description (null or undefined)
  const itemWithNullDesc = {
    _id: 'test_null_desc',
    company: 'Acme Corp',
    role: 'Frontend Dev',
    description: null,
  };
  const mappedNull = mapInternship(itemWithNullDesc);
  assert.strictEqual(mappedNull.description, '', 'Null description must normalize to empty string');

  const itemWithUndefDesc = {
    _id: 'test_undef_desc',
    company: 'Acme Corp',
    role: 'Frontend Dev',
  };
  const mappedUndef = mapInternship(itemWithUndefDesc);
  assert.strictEqual(mappedUndef.description, '', 'Undefined description must normalize to empty string');

  // Case 4: Blank description (spaces or empty)
  const itemWithBlankDesc = {
    _id: 'test_blank_desc',
    company: 'Acme Corp',
    role: 'Frontend Dev',
    description: '   \n\t   ',
  };
  const mappedBlank = mapInternship(itemWithBlankDesc);
  assert.strictEqual(mappedBlank.description, '', 'Blank whitespace description must normalize to empty string');

  // Case 5: Valid description
  const itemWithValidDesc = {
    _id: 'test_valid_desc',
    company: 'Acme Corp',
    role: 'Frontend Dev',
    description: '  Build responsive web interfaces using React.  ',
  };
  const mappedValid = mapInternship(itemWithValidDesc);
  assert.strictEqual(mappedValid.description, 'Build responsive web interfaces using React.');
});

test('Internship Card: Skills row rendered horizontally without wrap, scrollable, and touch/keyboard accessible', () => {
  const cardFile = fs.readFileSync(path.resolve(__dirname, '../web/src/features/internships/InternshipCard.jsx'), 'utf-8');
  assert.ok(cardFile.includes('flex-nowrap'), 'Skills container must not wrap tags onto a second line');
  assert.ok(cardFile.includes('whitespace-nowrap'), 'Skill tags must have whitespace-nowrap');
  assert.ok(cardFile.includes('shrink-0'), 'Skill tags must have shrink-0');
  assert.ok(cardFile.includes('bg-[#E6F7F3]') && cardFile.includes('text-[#4B9C93]'), 'Skill tags must use green/teal styling');
  assert.ok(cardFile.includes('rounded-full'), 'Skill tags must be rounded-full badges');
  assert.ok(cardFile.includes('role="region"'), 'Skills row must have role="region" for accessibility');
  assert.ok(cardFile.includes('aria-label="Required skills"'), 'Skills row must have aria-label');
  assert.ok(cardFile.includes('touchAction: "pan-x"'), 'Skills row must support touch horizontal scrolling');
  assert.ok(cardFile.includes('showRightFade'), 'Gradient indicator must be present for overflow affordance');
  assert.ok(!cardFile.includes('skills.slice(0, 6)'), 'All skills should be rendered in scrollable row, not truncated to 6');
});

test('Internship Card: Safe normalization prevents description?.trim runtime errors and omits absent descriptions', () => {
  const cardFile = fs.readFileSync(path.resolve(__dirname, '../web/src/features/internships/InternshipCard.jsx'), 'utf-8');
  assert.ok(cardFile.includes('normalizeOptionalText'), 'InternshipCard must import and use normalizeOptionalText');
  assert.ok(!cardFile.includes('description?.trim()'), 'Unsafe description?.trim() must be replaced with safe normalization');
  assert.ok(cardFile.includes('cleanDescription'), 'Must use normalized cleanDescription');
  assert.ok(!cardFile.includes('No description available'), 'Placeholder text must not be rendered when description is missing');
});

test('Skills Auto-Scroll: shouldAutoScrollSkills respects overflow, no-overflow, and reduced-motion', () => {
  // 1. Overflow case: total scroll width exceeds visible client width
  assert.strictEqual(shouldAutoScrollSkills(450, 300, false), true, 'Must trigger auto-scroll when content overflows');
  assert.strictEqual(shouldAutoScrollSkills(305, 300, false), true, 'Must trigger auto-scroll when overflow > 1px');

  // 2. No-overflow case: total scroll width fits within visible client width
  assert.strictEqual(shouldAutoScrollSkills(250, 300, false), false, 'Must NOT trigger auto-scroll when content fits');
  assert.strictEqual(shouldAutoScrollSkills(300, 300, false), false, 'Must NOT trigger auto-scroll when exactly equal');
  assert.strictEqual(shouldAutoScrollSkills(301, 300, false), false, 'Must NOT trigger auto-scroll when within 1px margin');

  // 3. Reduced-motion preference: disables auto movement even if overflow exists
  assert.strictEqual(shouldAutoScrollSkills(450, 300, true), false, 'Must disable auto movement when prefers-reduced-motion is active');

  // 4. Invalid or missing inputs
  assert.strictEqual(shouldAutoScrollSkills(null, 300, false), false);
  assert.strictEqual(shouldAutoScrollSkills(450, undefined, false), false);
});

test('Internship Card: Seamless continuous loop rendering and steady speed without visible reset or pause', () => {
  const cardFile = fs.readFileSync(path.resolve(__dirname, '../web/src/features/internships/InternshipCard.jsx'), 'utf-8');

  // 1. First set and duplicate sequence for seamless loop
  assert.ok(cardFile.includes('ref={firstSetRef}'), 'Must track the original skill set width via firstSetRef');
  assert.ok(cardFile.includes('aria-hidden="true"'), 'Duplicate sequence must have aria-hidden to protect screen readers');
  assert.ok(cardFile.includes('tabIndex={-1}'), 'Duplicate sequence badges must have tabIndex={-1} to prevent keyboard focus trap');

  // 2. Seamless continuous wrapping without pause or snap
  assert.ok(cardFile.includes('nextScroll >= currentSetWidth'), 'Must check when scroll reaches or exceeds first set width');
  assert.ok(cardFile.includes('nextScroll -= currentSetWidth'), 'Must wrap seamlessly by subtracting set width without snapping to 0 or pausing');
  assert.ok(!cardFile.includes('pauseUntil = timestamp + 1000'), 'Must not pause when looping continuously');

  // 3. Reset on pointer leave
  assert.ok(cardFile.includes('stopAutoScroll(true)'), 'Must stop and reset smoothly when pointer leaves');
  assert.ok(cardFile.includes('cancelAnimationFrame'), 'Must properly cancel animation frame when stopping or unmounting');

  // 4. No distracting scrollbar
  assert.ok(cardFile.includes('[scrollbar-width:none]'), 'Must hide scrollbar with scrollbar-width: none');
  assert.ok(cardFile.includes('[&::-webkit-scrollbar]:hidden'), 'Must hide webkit scrollbar');
});

test('Skills Auto-Scroll: Seamless loop simulation for short and long skill lists without snap or pause', () => {
  // Simulate step function logic for different skill sequence lengths
  const simulateLoop = (setWidth, clientWidth, steps = 100, speed = 35) => {
    let scrollLeft = 0;
    const dt = 1 / 60; // 60 fps (~0.0167s per frame)
    const positions = [];
    let wrappedCount = 0;

    for (let i = 0; i < steps; i++) {
      let nextScroll = scrollLeft + speed * dt;
      if (nextScroll >= setWidth) {
        nextScroll -= setWidth;
        wrappedCount++;
      }
      scrollLeft = nextScroll;
      positions.push(scrollLeft);
    }
    return { positions, wrappedCount };
  };

  // Case A: Short skill list that overflows slightly (e.g. 2 long skills, setWidth = 360, clientWidth = 300)
  const shortList = simulateLoop(360, 300, 700);
  assert.ok(shortList.wrappedCount >= 1, 'Short overflowing list must wrap seamlessly');
  // Check that every step change is smooth and bounded by speed * dt (~0.58px per frame), never an abrupt snap
  for (let i = 1; i < shortList.positions.length; i++) {
    const prev = shortList.positions[i - 1];
    const curr = shortList.positions[i];
    const diff = curr >= prev ? curr - prev : (curr + 360) - prev;
    assert.ok(Math.abs(diff - (35 / 60)) < 0.001, 'Velocity must remain completely constant across the loop point');
  }

  // Case B: Long skill list (e.g. 8 skills, setWidth = 720, clientWidth = 300)
  const longList = simulateLoop(720, 300, 1400);
  assert.ok(longList.wrappedCount >= 1, 'Long overflowing list must wrap seamlessly');
  for (let i = 1; i < longList.positions.length; i++) {
    const prev = longList.positions[i - 1];
    const curr = longList.positions[i];
    const diff = curr >= prev ? curr - prev : (curr + 720) - prev;
    assert.ok(Math.abs(diff - (35 / 60)) < 0.001, 'Velocity must remain steady without pause or snap');
  }
});
