// Drives the real studio UI in a browser against the fixture app.
//   dashboard -> open a page -> the live frame -> select from Layers and from the canvas
//   -> add a class in the inspector -> the file and all frames change -> undo with Ctrl+Z
// Run with: pnpm test:studio     Pass a folder as the first argument to save screenshots.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startEngine } from '../dist/index.js';
import { prepareFixture } from '../../../scripts/fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// A private copy: never the real example app, which may be open in a dev session.
const root = prepareFixture('studio');
const studioDir = path.resolve(here, '../../studio-ui/dist');
const pageFile = path.join(root, 'app/page.tsx');
const original = readFileSync(pageFile, 'utf8');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

let failed = false;
const check = (label, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

/** Polls the page file until it equals `expected` (or 8 seconds pass). */
async function fileBecomes(expected) {
  for (let i = 0; i < 80; i++) {
    if (readFileSync(pageFile, 'utf8') === expected) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/** Notices the studio showed while undoing, for diagnosis. */
const notices = [];
let engine;
let browser;
try {
  engine = await startEngine({ root, port: 4412, studioDir, stdio: 'ignore' });
  const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  // Errors thrown by the user's app in the frames (its Next.js chunks) are the app's, not
  // the studio's: kept apart and shown, never counted as a studio failure.
  const appErrors = [];
  page.on('pageerror', (e) =>
    (/\/_next\//.test(e.stack ?? '') ? appErrors : errors).push(String(e)),
  );
  const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

  console.log('Dashboard');
  await page.goto(engine.url);
  await page.getByText('Connected').waitFor({ timeout: 15000 });
  const card = page.getByRole('button', { name: /app\/page\.tsx/ });
  await card
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  check('lists the real route', (await card.count()) === 1, `${await card.count()} cards`);
  await page.waitForTimeout(1500);
  await shot('dashboard');

  console.log('Editor');
  await card.click();
  // One frame at a time; the top bar switches it.
  const desktop = page.frameLocator('iframe[data-frame]');
  const frameButton = (name) => page.getByRole('radio', { name, exact: true });
  const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
  await desktop.locator('main[data-os]').waitFor({ timeout: 30000 });
  check('one frame shows the running app', (await page.locator('iframe:visible').count()) === 1);
  // Wait for the page's styles to reach the expected layout; never read just once.
  const columns = async (expected) => {
    let n = 0;
    for (let i = 0; i < 150 && n !== expected; i++) {
      n = await desktop
        .locator('section.grid')
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
        .catch(() => 0);
      if (n !== expected) await page.waitForTimeout(100);
    }
    return n;
  };
  const desktopColumns = await columns(3);
  await frameButton('Phone').click();
  await page.locator('iframe[data-frame="phone"]').waitFor();
  await desktop.locator('main[data-os]').waitFor({ timeout: 30000 });
  const phoneColumns = await columns(1);
  await frameButton('Desktop').click();
  await page.locator('iframe[data-frame="desktop"]').waitFor();
  await desktop.locator('main[data-os]').waitFor({ timeout: 30000 });
  check(
    'the frame switch shows the page at real breakpoint widths',
    desktopColumns === 3 && phoneColumns === 1,
    `${desktopColumns} / ${phoneColumns}`,
  );
  check('Layers shows the page file', (await page.getByTitle('app/page.tsx').count()) >= 1);
  await tab('Design');

  console.log('Select from Layers, edit classes');
  await page.locator('[data-layer="section"]').first().click();
  await page.getByText('md:grid-cols-3', { exact: true }).waitFor();
  const boxes = () => page.locator('[data-outline=selected]').count();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-outline=selected]').length === 1,
  );
  check('the selection is outlined in the frame', (await boxes()) === 1);
  await shot('selected');

  // Mobile-first: the Phone frame edits base classes, Tablet writes md:, Desktop writes lg:.
  const addClass = async (frameButton, token) => {
    await page.getByRole('radio', { name: frameButton, exact: true }).click();
    await page.getByLabel('Add classes').fill(token);
    await page.getByLabel('Add classes').press('Enter');
  };
  const before = 'md:grid-cols-3"';
  const firstEdit = Date.now();
  await addClass('Phone', 'os-ui-probe');
  const written = await fileBecomes(original.replace(before, 'md:grid-cols-3 os-ui-probe"'));
  const wroteAfter = Date.now() - firstEdit;
  // The first edit after a cold start pays for the dev server's first recompile.
  const reached = await Promise.all([
    desktop.locator('section.os-ui-probe').waitFor({ timeout: 90000 }),
  ]).then(
    () => true,
    () => false,
  );
  check(
    'the edit reaches the frame',
    written && reached,
    `file written after ${wroteAfter} ms, frames updated after ${Date.now() - firstEdit} ms`,
  );
  check(
    'Phone frame writes an unprefixed base class, and nothing else changes',
    readFileSync(pageFile, 'utf8') === original.replace(before, 'md:grid-cols-3 os-ui-probe"'),
  );
  await page.getByText('os-ui-probe', { exact: true }).waitFor();
  check(
    'the selection survived the edit',
    (await page.getByRole('heading', { name: 'section', exact: true }).count()) === 1,
  );
  await page.waitForFunction(
    () => document.querySelectorAll('[data-outline=selected]').length === 1,
  );
  check('and is still outlined', true);

  await addClass('Tablet', 'os-tab');
  await page.getByText('md:os-tab', { exact: true }).waitFor({ timeout: 15000 });
  await addClass('Desktop', 'os-desk xl:os-explicit');
  await page.getByText('lg:os-desk', { exact: true }).waitFor({ timeout: 15000 });
  check(
    'Tablet writes md:, Desktop writes lg:, an explicit prefix is kept as typed',
    readFileSync(pageFile, 'utf8') ===
      original.replace(before, 'md:grid-cols-3 os-ui-probe md:os-tab lg:os-desk xl:os-explicit"'),
    readFileSync(pageFile, 'utf8').match(/md:grid-cols-3[^"]*/)?.[0],
  );

  await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 4; i++) {
    const beforeUndo = readFileSync(pageFile, 'utf8');
    await page.keyboard.press('Control+z');
    for (let t = 0; t < 50 && readFileSync(pageFile, 'utf8') === beforeUndo; t++) {
      await page.waitForTimeout(100);
      // An undo the engine refuses shows a notice; surface it instead of failing silently.
      const said = await page.locator('[role=status]').allTextContents();
      if (said.length > 0 && !notices.includes(said[0])) notices.push(said[0]);
    }
  }
  check(
    'undoing each step restores the file byte for byte',
    await fileBecomes(original),
    notices.length > 0 ? `the studio said: ${notices.join(' | ')}` : '',
  );
  await desktop.locator('section.os-ui-probe').waitFor({ state: 'detached', timeout: 15000 });

  console.log('Insert and drag in Layers');
  const undoFromCanvas = async () => {
    await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+z');
  };
  // A Layers row that can be dragged, by element name.
  const row = (name) =>
    page.locator('[draggable="true"]').filter({ has: page.locator(`[data-layer="${name}"]`) });
  await row('section').click();
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page
    .getByRole('group', { name: 'Insert' })
    .getByRole('button', { name: 'Heading' })
    .click();
  await desktop.locator('section.grid > h2').waitFor({ timeout: 15000 });
  check(
    'Insert adds a formatted element at the end of the selection, and nothing else',
    readFileSync(pageFile, 'utf8') ===
      original.replace(
        '      </section>',
        '        <h2 className="text-2xl font-semibold">Heading</h2>\n      </section>',
      ),
  );
  await undoFromCanvas();
  await desktop.locator('section.grid > h2').waitFor({ state: 'detached', timeout: 15000 });
  check('undo removes it again', readFileSync(pageFile, 'utf8') === original);

  // C.1: the Insert menu closes on a press outside it, and on Escape.
  const insertMenu = page.getByRole('group', { name: 'Insert' });
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await insertMenu.waitFor();
  await page.getByRole('heading', { name: 'Pages' }).click();
  check(
    'the Insert menu closes on a click outside it',
    await insertMenu.waitFor({ state: 'detached', timeout: 3000 }).then(
      () => true,
      () => false,
    ),
  );
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await insertMenu.waitFor();
  await page.keyboard.press('Escape');
  check(
    'and on Escape',
    await insertMenu.waitFor({ state: 'detached', timeout: 3000 }).then(
      () => true,
      () => false,
    ),
  );

  // C.2: Layers rows collapse; collapse all shows a page as its sections.
  const articleRows = page.locator('[data-layer="article"]');
  await page.getByRole('button', { name: 'Collapse all layers' }).click();
  check(
    'collapse all hides what is inside each section',
    (await articleRows.count()) === 0 && (await page.locator('[data-layer="section"]').count()) > 0,
  );
  await page.getByRole('button', { name: 'Expand section', exact: true }).first().click();
  check('a row’s arrow shows its children again', (await articleRows.count()) > 0);
  await page.getByRole('button', { name: 'Expand all layers' }).click();
  await page.getByRole('button', { name: 'Collapse all layers' }).click();
  await desktop
    .locator('article[data-os]')
    .first()
    .click({ position: { x: 4, y: 4 } });
  check(
    'selecting inside a collapsed row opens the rows above it',
    await articleRows
      .first()
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await page.getByRole('button', { name: 'Expand all layers' }).click();

  // C.4: the Components tab lists the project's own components and inserts them.
  await row('section').click();
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await insertMenu.getByRole('radio', { name: 'Components' }).click();
  await insertMenu.getByRole('button', { name: 'Add Counter' }).waitFor({ timeout: 10000 });
  const listed = await insertMenu
    .getByRole('button', { name: /^Add / })
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  check(
    "the Components tab lists the project's components",
    listed.includes('Add Counter') && listed.includes('Add Hero'),
    listed.join(', '),
  );
  await insertMenu.getByRole('button', { name: 'Add Counter' }).click();
  let addedCounter = false;
  for (let i = 0; i < 80 && !addedCounter; i++) {
    addedCounter = readFileSync(pageFile, 'utf8').includes('        <Counter />\n      </section>');
    if (!addedCounter) await page.waitForTimeout(100);
  }
  const afterCounter = readFileSync(pageFile, 'utf8');
  check(
    'adding one inserts it inside the selection, reusing the import the page has',
    addedCounter && afterCounter.match(/from '@\/components\/Counter'/g)?.length === 1,
  );
  await undoFromCanvas();
  check('undo takes it out again', await fileBecomes(original));

  // C.5: Make component. The grid uses the page's own `features` list: refused, and said why.
  await row('section').click();
  await page.getByRole('button', { name: 'Make component' }).click();
  await page.getByLabel('Component name').fill('Feature grid');
  await page.getByRole('button', { name: 'Make FeatureGrid' }).click();
  check(
    'Make component refuses markup that uses the page’s own values, and says which',
    await page
      .locator('[role=status]')
      .filter({ hasText: 'uses "features" from this page' })
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  check('and writes nothing', readFileSync(pageFile, 'utf8') === original);
  // A heading of its own moves: into components/SectionTitle.tsx, with <SectionTitle /> left.
  await row('section').click();
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await insertMenu.getByRole('radio', { name: 'Elements' }).click();
  await insertMenu.getByRole('button', { name: 'Heading' }).click();
  await desktop.locator('section.grid > h2').waitFor({ timeout: 15000 });
  const withHeading = readFileSync(pageFile, 'utf8');
  await page.locator('[data-layer="h2"]').last().click();
  await page.getByRole('button', { name: 'Make component' }).click();
  await page.getByLabel('Component name').fill('SectionTitle');
  await page.getByLabel('Component name').press('Enter');
  const titleFile = path.join(root, 'components/SectionTitle.tsx');
  let made = false;
  for (let i = 0; i < 80 && !made; i++) {
    made = readFileSync(pageFile, 'utf8').includes('<SectionTitle />');
    if (!made) await page.waitForTimeout(100);
  }
  check(
    'Make component moves the element into components/ and leaves <Name /> with its import',
    made &&
      existsSync(titleFile) &&
      readFileSync(titleFile, 'utf8').includes(
        '<h2 className="text-2xl font-semibold">Heading</h2>',
      ) &&
      /import \{ SectionTitle \} from '@\/components\/SectionTitle';/.test(
        readFileSync(pageFile, 'utf8'),
      ),
  );
  await desktop.locator('section.grid > h2').waitFor({ timeout: 20000 });
  check('the page still shows it', (await desktop.locator('section.grid > h2').count()) === 1);
  await undoFromCanvas();
  check('undo puts the element back in the page', await fileBecomes(withHeading));
  await undoFromCanvas();
  await fileBecomes(original);
  rmSync(titleFile, { force: true });

  /** What the frame shows, to explain a page that did not update. */
  const frameState = () =>
    desktop
      .locator('body')
      .evaluate((b) =>
        JSON.stringify({
          ready: b.ownerDocument.readyState,
          overlay: !!b.ownerDocument.querySelector('nextjs-portal'),
          main: (b.querySelector('main')?.innerHTML ?? b.innerHTML).slice(0, 1500),
        }),
      )
      .catch((e) => String(e).slice(0, 200));

  // L.5: the Library tab draws each component live, and adds it with its file and import.
  await row('section').click();
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const insertGroup = page.getByRole('group', { name: 'Insert' });
  await insertGroup.getByRole('radio', { name: 'Library' }).click();
  await page.waitForTimeout(1200);
  await shot('insert-library-top');
  const thumb = insertGroup.locator('[data-library-thumbnail="text-reveal"]');
  await thumb.hover();
  check(
    'the Library tab draws Text reveal live, and it ends fully shown',
    await page
      .waitForFunction(
        () => {
          const spans = document.querySelectorAll('[data-library-thumbnail="text-reveal"] span');
          return (
            spans.length > 3 && [...spans].every((s) => Number(getComputedStyle(s).opacity) === 1)
          );
        },
        null,
        { timeout: 5000 },
      )
      .then(
        () => true,
        () => false,
      ),
  );
  await shot('insert-library');
  if (shots) {
    await insertGroup.locator('.overflow-y-auto').evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.waitForTimeout(1200);
    await shot('insert-library-end');
    await insertGroup.locator('.overflow-y-auto').evaluate((el) => el.scrollTo(0, 0));
  }
  await insertGroup.getByRole('button', { name: 'Add Text reveal' }).click();
  const libraryFile = path.join(root, 'components/ui/text-reveal.tsx');
  let inserted = false;
  for (let i = 0; i < 80 && !inserted; i++) {
    inserted = readFileSync(pageFile, 'utf8').includes('        <TextReveal />\n      </section>');
    if (!inserted) await page.waitForTimeout(100);
  }
  check(
    'adding it writes components/ui/text-reveal.tsx, imports it and inserts it',
    inserted,
    readFileSync(pageFile, 'utf8').split('\n').slice(0, 6).join(' / '),
  );
  check(
    'the file and the import are there',
    existsSync(libraryFile) &&
      /import \{ TextReveal \} from ['"](@\/|\.\.\/)components\/ui\/text-reveal['"]/.test(
        readFileSync(pageFile, 'utf8'),
      ),
  );
  check(
    'the page shows it',
    await desktop
      .getByText('people', { exact: false })
      .first()
      .waitFor({ timeout: 90000 })
      .then(
        () => true,
        () => false,
      ),
    await frameState(),
  );
  // L.6: the Props panel edits this instance's props, read from the component's signature.
  const added = readFileSync(pageFile, 'utf8');
  const pageBecomes = async (test) => {
    for (let i = 0; i < 80; i++) {
      if (test(readFileSync(pageFile, 'utf8'))) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  await page.locator('[data-layer="TextReveal"]').click();
  await tab('Design');
  const textField = page.getByLabel('Text', { exact: true });
  await textField.waitFor({ timeout: 10000 });
  await shot('props');
  await textField.fill('Hello from the props panel');
  await textField.blur();
  check(
    'the Props panel writes a prop on this instance',
    await pageBecomes((c) => c.includes('<TextReveal text="Hello from the props panel" />')),
  );
  check(
    'the page shows the new text',
    await desktop
      .getByText('panel', { exact: false })
      .first()
      .waitFor({ timeout: 90000 })
      .then(
        () => true,
        () => false,
      ),
    await frameState(),
  );
  await page
    .getByRole('radiogroup', { name: 'By' })
    .getByRole('radio', { name: 'letters' })
    .click();
  check(
    'a choice prop is written at once',
    await pageBecomes((c) =>
      /<TextReveal\s+text="Hello from the props panel"\s+by="letters"\s*\/>/.test(c),
    ),
  );
  await page.getByRole('button', { name: 'Reset Text' }).click();
  check(
    'reset removes the prop, so the default applies',
    await pageBecomes((c) => /<TextReveal by="letters" \/>/.test(c)),
  );
  // L.7: in the component's own file, values set per use show their prop, not a field.
  await desktop.locator('p span.inline-block').first().click();
  // The stagger parent: the first motion.span row of text-reveal.tsx (its words come after).
  await page.locator('[data-layer="motion.span"]').first().click();
  await tab('Animate');
  const notes = async () =>
    page
      .getByRole('note')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')).sort());
  let marked = [];
  for (let i = 0; i < 50 && marked.length < 3; i++) {
    marked = await notes();
    if (marked.length < 3) await page.waitForTimeout(100);
  }
  check(
    "the Animate tab in the component's file tags each value set per use with its prop",
    JSON.stringify(marked) ===
      JSON.stringify([
        'Duration: set per use by the duration prop',
        'Each child from Move Y: set per use by the rise prop',
        'Each: set per use by the each prop',
      ]),
    marked.join(' | '),
  );
  await shot('per-use');
  await tab('Design');
  for (let i = 0; i < 3; i++) {
    const before = readFileSync(pageFile, 'utf8');
    await undoFromCanvas();
    await pageBecomes((c) => c !== before);
  }
  check('undo takes the prop edits back one at a time', await fileBecomes(added));
  await undoFromCanvas();
  check('one undo takes the component and its import out', await fileBecomes(original));
  // L.14: the first library component also brought the reduced-motion provider, as its own
  // undo step. Taking it back leaves the layout as it was, for the effects below.
  const layoutPath = path.join(root, 'app/layout.tsx');
  check(
    'the first library component brought reduced-motion support to the root layout',
    readFileSync(layoutPath, 'utf8').includes('<MotionProvider>'),
  );
  await undoFromCanvas();
  let layoutBack = false;
  for (let i = 0; i < 80 && !layoutBack; i++) {
    layoutBack = !readFileSync(layoutPath, 'utf8').includes('MotionProvider');
    if (!layoutBack) await page.waitForTimeout(100);
  }
  check('one more undo takes the provider back out', layoutBack);
  // Back to a project that animates nothing, for the first effect below: the shared files
  // stay after an undo by design, so they are removed here, and the engine's watcher
  // given a moment to see it.
  rmSync(path.join(root, 'components/ui'), { recursive: true, force: true });
  rmSync(path.join(root, 'lib'), { recursive: true, force: true });
  rmSync(path.join(root, 'components/openstudio/motion-provider.tsx'), { force: true });
  await page.waitForTimeout(1500);

  await row('Counter').dragTo(row('section'), { targetPosition: { x: 60, y: 3 } });
  await page.getByRole('heading', { name: 'Counter', exact: true }).waitFor({ timeout: 15000 });
  const counterLine = '      <Counter />\n';
  const movedUp = original
    .replace(counterLine, '')
    .replace('      <section', counterLine + '      <section');
  check('dragging a row above another moves the element in source', await fileBecomes(movedUp));
  check(
    'the selection follows the moved element',
    (await page.getByRole('heading', { name: 'Counter', exact: true }).count()) === 1,
  );
  const order = () =>
    page.evaluate(() =>
      Array.from(
        document.querySelector('iframe[data-frame]')?.contentDocument?.querySelector('main')
          ?.children ?? [],
      )
        .map((c) => c.tagName)
        .join(' '),
    );
  const reordered = await page
    .waitForFunction(
      () => {
        const frame = document.querySelector('iframe[data-frame]');
        const main = frame?.contentDocument?.querySelector('main');
        return main?.children[1]?.tagName === 'BUTTON';
      },
      null,
      { timeout: 30000 },
    )
    .then(
      () => true,
      () => false,
    );
  check('the page shows the new order', reordered, reordered ? '' : `main is: ${await order()}`);
  await undoFromCanvas();
  await page.waitForTimeout(600);
  check('undo puts it back byte for byte', readFileSync(pageFile, 'utf8') === original);

  const rootRow = page.locator('[data-layer="main"]');
  check(
    'a component root cannot be dragged',
    (await row('main').count()) === 0 && (await rootRow.count()) === 1,
  );

  console.log('Style inspector');
  await row('section').click();
  const gap = page.getByLabel('Gap', { exact: true });
  const was = 'grid gap-4 md:grid-cols-3';
  const classesAre = (list) => fileBecomes(original.replace(was, list));

  await frameButton('Phone').click();
  check(
    'controls show what the classes mean',
    (await gap.inputValue()) === '4' && (await page.getByLabel('Display').inputValue()) === 'grid',
  );
  await gap.selectOption('8');
  check(
    'Phone: changing Gap replaces the base class',
    await classesAre('grid md:grid-cols-3 gap-8'),
  );

  await frameButton('Tablet').click();
  check(
    'Tablet shows the inherited base value',
    (await gap.inputValue()) === '8' && (await page.getByText('from base').count()) >= 1,
  );
  await gap.selectOption('2');
  check(
    'Tablet: changing Gap adds an md: class and keeps the base',
    await classesAre('grid md:grid-cols-3 gap-8 md:gap-2'),
  );

  await page.getByLabel('Fill').fill('zinc-50');
  await page.getByLabel('Fill').press('Enter');
  check(
    'a colour is written as a class at the active breakpoint',
    await classesAre('grid md:grid-cols-3 gap-8 md:gap-2 md:bg-zinc-50'),
  );

  // The page really differs: 32px on Phone, 8px from Tablet up. One frame at a time.
  const gapIn = async (frame) => {
    await frameButton(frame).click();
    await page.locator(`iframe[data-frame="${frame.toLowerCase()}"]`).waitFor();
    for (let i = 0; i < 150; i++) {
      const gap = await page.evaluate(() => {
        const el = document
          .querySelector('iframe[data-frame]')
          ?.contentDocument?.querySelector('section.grid');
        return el ? getComputedStyle(el).rowGap : null;
      });
      if (gap === (frame === 'Phone' ? '32px' : '8px')) return gap;
      await page.waitForTimeout(100);
    }
    return 'unchanged';
  };
  const gaps = (await gapIn('Phone')) + ' / ' + (await gapIn('Desktop'));
  check('the page really differs: 32px on Phone, 8px from Tablet up', gaps === '32px / 8px', gaps);
  await frameButton('Tablet').click();

  await page.getByLabel('Fill').fill('not a colour');
  await page.getByLabel('Fill').press('Enter');
  await page.getByText('is not a Tailwind colour').waitFor({ timeout: 5000 });
  check(
    'an invalid colour is refused, not written',
    readFileSync(pageFile, 'utf8').includes('md:bg-zinc-50"'),
  );

  await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) {
    const beforeUndo = readFileSync(pageFile, 'utf8');
    await page.keyboard.press('Control+z');
    for (let t = 0; t < 50 && readFileSync(pageFile, 'utf8') === beforeUndo; t++)
      await page.waitForTimeout(100);
  }
  check('three undos restore the file byte for byte', await fileBecomes(original));
  await frameButton('Desktop').click();
  await page.locator('iframe[data-frame="desktop"]').waitFor();
  await desktop.locator('main[data-os]').waitFor({ timeout: 30000 });

  console.log('Duplicate');
  await row('Counter').click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('iframe[data-frame]')
        ?.contentDocument?.querySelectorAll('main > button[data-os]').length === 2,
    null,
    { timeout: 15000 },
  );
  check(
    'Duplicate copies the element right after itself, and nothing else',
    readFileSync(pageFile, 'utf8') === original.replace(counterLine, counterLine + counterLine),
  );
  await undoFromCanvas();
  // Waits for the file, like the other undo checks: a fixed 600 ms was too short on a busy machine.
  check('undo removes the copy', await fileBecomes(original));

  await page.waitForFunction(
    () =>
      document
        .querySelector('iframe[data-frame]')
        ?.contentDocument?.querySelectorAll('main > button[data-os]').length === 1,
    null,
    { timeout: 15000 },
  );
  await page.waitForTimeout(500);

  console.log('Drag on the canvas');
  const dragOnCanvas = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 14 });
    const lines = await page.locator('[data-drop-indicator]').count();
    await page.mouse.up();
    return lines;
  };
  const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const counterBox = await desktop.locator('main > button[data-os]').boundingBox();
  const gridBox = await desktop.locator('section.grid').boundingBox();
  // Release just inside the top edge of the grid section: "above it, in its parent".
  const shown = await dragOnCanvas(centre(counterBox), {
    x: gridBox.x + gridBox.width / 2,
    y: gridBox.y + 1,
  });
  check('a drop line is shown while dragging', shown === 1);
  await page.getByRole('heading', { name: 'Counter', exact: true }).waitFor({ timeout: 15000 });
  const draggedOk = await fileBecomes(movedUp);
  const shape = () =>
    (readFileSync(pageFile, 'utf8').match(/^ {6}<[A-Za-z]+/gm) ?? [])
      .map((t) => t.trim())
      .join(' ');
  check(
    'dragging the rendered button moves <Counter /> in the page source',
    draggedOk,
    draggedOk
      ? ''
      : `main is now: ${shape()} | notice: ${(await page.locator('[role=status]').allTextContents()).join('/')}`,
  );
  await undoFromCanvas();
  check('undo puts it back byte for byte', await fileBecomes(original));

  // The undo re-renders the page. Measure positions only once the old order is back.
  await page.waitForFunction(
    () => {
      const frame = document.querySelector('iframe[data-frame]');
      const main = frame?.contentDocument?.querySelector('main');
      return main?.children[1]?.tagName === 'SECTION' && main.children[2]?.tagName === 'BUTTON';
    },
    null,
    { timeout: 15000 },
  );
  await page.waitForTimeout(500);
  const cards = desktop.locator('article[data-os]');
  // The undo also sends the studio a new outline. Until it arrives the card cannot be
  // looked up, and the drag is refused with a general message instead of this one.
  let lockedLines = 0;
  for (let attempt = 1; ; attempt++) {
    const firstCard = await cards.nth(0).boundingBox();
    lockedLines = await dragOnCanvas(
      // Top padding, centred: the corner itself is rounded off and belongs to the grid.
      { x: firstCard.x + firstCard.width / 2, y: firstCard.y + 3 },
      centre(await cards.nth(2).boundingBox()),
    );
    const told = await page
      .getByText('List items come from data')
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
    if (told) break;
    const notice = (await page.locator('[role=status]').allTextContents()).join(' / ');
    console.log(`  info drag ${attempt} of a list item said "${notice}"`);
    if (attempt === 3) throw new Error('A list item was never refused as coming from data');
  }
  check(
    'a list item refuses to drag and says why',
    lockedLines === 0 && readFileSync(pageFile, 'utf8') === original,
  );

  console.log('Select on the canvas');
  await desktop.locator('h1').first().click();
  await page.getByTitle('components/Hero.tsx').first().waitFor();
  check('a click resolves into the component file', true);
  await page.waitForFunction(
    () => document.querySelectorAll('[data-outline=selected]').length === 2,
  );
  check('both <Hero /> headings are outlined', (await boxes()) === 2);
  check(
    'the app did not handle the click',
    (await desktop.locator('button[data-os]').textContent()).includes('Clicked 0 times'),
  );
  await desktop.locator('button[data-os]').click();
  check(
    'nor a click on its button',
    (await desktop.locator('button[data-os]').textContent()).includes('Clicked 0 times'),
  );
  await shot('canvas-select');

  console.log('Effects: real Motion code');
  await row('section').click();
  await tab('Animate');
  const fileHas = async (text) => {
    for (let i = 0; i < 80; i++) {
      const now = readFileSync(pageFile, 'utf8');
      if (typeof text === 'string' ? now.includes(text) : text.test(now)) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  await page.getByRole('button', { name: 'Add effect' }).click();
  await page.getByRole('button', { name: 'In view', exact: true }).click();
  const animated = original
    .replace(
      "import { Hero } from '@/components/Hero';\n",
      "import { Hero } from '@/components/Hero';\nimport * as motion from 'motion/react-client';\n",
    )
    .replace(
      '      <section className="grid gap-4 md:grid-cols-3">',
      [
        '      <motion.section',
        '        className="grid gap-4 md:grid-cols-3"',
        '        initial={{ opacity: 0, y: 24 }}',
        '        whileInView={{ opacity: 1, y: 0 }}',
        '        viewport={{ once: true, amount: 0.3 }}',
        "        transition={{ type: 'spring', duration: 0.6, bounce: 0.2 }}",
        '      >',
      ].join('\n'),
    )
    .replace('      </section>', '      </motion.section>');
  const wrote = await fileBecomes(animated);
  check(
    'adding In view writes the import, motion.section and its props, formatted',
    wrote,
    wrote
      ? ''
      : readFileSync(pageFile, 'utf8')
          .split('\n')
          .filter((l) => /motion|initial|whileInView|viewport|transition/.test(l))
          .join(' | '),
  );
  await page
    .getByRole('heading', { name: 'motion.section', exact: true })
    .waitFor({ timeout: 15000 });
  check('the selection follows the element under its new name', true);

  // Reduced motion (2.23): the first animation brings the provider into the root layout.
  const layoutFile = path.join(root, 'app/layout.tsx');
  let layoutNow = '';
  for (let i = 0; i < 80 && !layoutNow.includes('<MotionProvider>'); i++) {
    await page.waitForTimeout(100);
    layoutNow = readFileSync(layoutFile, 'utf8');
  }
  check(
    'the first animation adds reduced-motion support to the root layout, and says so',
    layoutNow.includes('<MotionProvider>{children}</MotionProvider>') &&
      existsSync(path.join(root, 'components/openstudio/motion-provider.tsx')) &&
      (await page
        .getByText('Added reduced-motion support to app/layout.tsx')
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        )),
  );
  check(
    'the Animate tab shows it is respected',
    (await page.getByLabel('Reduced motion', { exact: true }).inputValue()) === 'respect',
  );
  const reducedInFrame = () =>
    page.evaluate(
      () =>
        document
          .querySelector('iframe[data-frame]')
          ?.contentWindow?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? null,
    );
  await page.getByRole('button', { name: 'Preview reduced motion' }).click();
  let reducedOn = null;
  for (let i = 0; i < 150 && reducedOn !== true; i++) {
    await page.waitForTimeout(100);
    reducedOn = await reducedInFrame().catch(() => null);
  }
  check('Preview reduced motion loads the frame as a reduced-motion visitor', reducedOn === true);
  // Every frame reloads; wait until all have started before going on (a page torn down
  // mid-start raises a Next.js router error).
  const framesReady = () =>
    page
      .waitForFunction(
        () =>
          Array.from(document.querySelectorAll('iframe')).every(
            (f) =>
              f.contentDocument?.readyState === 'complete' &&
              f.contentDocument.querySelector('main[data-os]'),
          ),
        null,
        { timeout: 60000 },
      )
      .catch(async (error) => {
        // Say which frame did not get there, and what it shows instead.
        const states = await page.evaluate(() =>
          Array.from(document.querySelectorAll('iframe')).map(
            (f) =>
              `${f.title}: ${f.contentDocument?.readyState ?? 'no document'}, ${
                f.contentDocument?.querySelector('main[data-os]') ? 'page' : 'no page'
              }, "${(f.contentDocument?.body?.innerText ?? '').slice(0, 80).replace(/\s+/g, ' ')}"`,
          ),
        );
        throw new Error(`frames not ready: ${states.join(' | ')}`, { cause: error });
      });
  await framesReady();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Preview reduced motion' }).click();
  let reducedOff = null;
  for (let i = 0; i < 150 && reducedOff !== false; i++) {
    await page.waitForTimeout(100);
    reducedOff = await reducedInFrame().catch(() => null);
  }
  check('and turning it off brings the normal page back', reducedOff === false);
  await framesReady();
  await page.waitForTimeout(1000);
  await desktop.locator('main[data-os]').waitFor({ timeout: 30000 });
  await page
    .getByRole('heading', { name: 'motion.section', exact: true })
    .waitFor({ timeout: 15000 });

  // The Timeline: a bar per animated property; dragging writes the timing.
  const bar = page.getByRole('slider', { name: 'section · opacity timing' });
  await bar.waitFor({ timeout: 10000 });
  check(
    'the Timeline shows a bar per animated property',
    (await page.getByRole('slider', { name: 'section · y timing' }).count()) === 1,
  );
  const dragBy = async (locator, dx) => {
    const b = await locator.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  const trackWidth = (await bar.locator('xpath=..').boundingBox()).width;
  const seconds = (s) => (trackWidth / 1.2) * s; // the scale is 0 to 1.2s here
  await dragBy(bar.locator('[data-grip="end"]'), seconds(0.2));
  check(
    'dragging the end of a bar changes the duration',
    await fileHas("transition={{ type: 'spring', duration: 0.8, bounce: 0.2 }}"),
  );
  await dragBy(bar, seconds(0.1));
  check(
    'dragging the bar sets a delay',
    await fileHas(
      /transition=\{\{ type: 'spring', duration: 0\.8, bounce: 0\.2, delay: 0\.1\d? \}\}/,
    ),
  );
  await shot('timeline');
  await page.locator('[data-canvas]').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  await page.keyboard.press('Control+z');
  check('two undos take the timeline edits back', await fileBecomes(animated));
  await row('motion.section').click();
  await tab('Animate');
  await page.waitForFunction(
    () => {
      const el = document
        .querySelector('iframe[data-frame]')
        ?.contentDocument?.querySelector('main > section.grid');
      return !!el && el.getAttribute('style') !== null && getComputedStyle(el).opacity === '1';
    },
    null,
    { timeout: 30000 },
  );
  check('the page runs it: Motion drives the element and it ends fully visible', true);

  // Live preview: the frame's own Motion replays the effect on the real element.
  const target = () =>
    document
      .querySelector('iframe[data-frame]')
      ?.contentDocument?.querySelector('main > section.grid');
  await page.waitForFunction(
    () => !!document.querySelector('iframe[data-frame]')?.contentWindow?.Motion,
    null,
    { timeout: 20000 },
  );
  check("the project's own Motion is loaded into the frame for preview", true);

  // 2.15: a value edit replays within 100 ms. Measured in the page, from the moment the
  // Duration field changes to the first frame in which the real element moves.
  const replayMs = await page.evaluate(async () => {
    const input = document.querySelector('input[aria-label="Duration in seconds"]');
    const el = document
      .querySelector('iframe[data-frame]')
      ?.contentDocument?.querySelector('main > section.grid');
    if (!input || !el) return null;
    const look = () => getComputedStyle(el).opacity + getComputedStyle(el).transform;
    const before = look();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const start = performance.now();
    setter.call(input, String(Number(input.value) + 0.1));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return new Promise((resolve) => {
      const tick = () => {
        if (look() !== before) return resolve(performance.now() - start);
        if (performance.now() - start > 2000) return resolve(Infinity);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  });
  check(
    'a value edit replays on the element within 100 ms',
    replayMs !== null && replayMs <= 100,
    `${replayMs?.toFixed?.(0)} ms`,
  );
  await page.waitForTimeout(1500);
  // Put the duration back, through the file, so the rest of the check sees what it expects.
  await page.getByLabel('Duration in seconds').fill('0.6');
  await fileHas("transition={{ type: 'spring', duration: 0.6, bounce: 0.2 }}");
  await page.waitForTimeout(1500);

  // 2.16: Scroll test. The element waits below the canvas in its start state and comes into
  // view; it fades in only once 30% of it shows (its viewport amount), as on the real page.
  const scrollSamples = page.evaluate(async () => {
    const frame = document.querySelector('iframe[data-frame]');
    const canvas = document.querySelector('[data-canvas]').getBoundingClientRect();
    const el = frame.contentDocument.querySelector('main > section.grid');
    const rows = [];
    const start = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        const f = frame.getBoundingClientRect();
        const zoom = f.width / frame.offsetWidth;
        const r = el.getBoundingClientRect();
        const top = f.top + r.top * zoom - canvas.top;
        const h = r.height * zoom;
        const shown = Math.max(0, Math.min(canvas.height, top + h) - Math.max(0, top)) / h;
        rows.push({ shown, opacity: Number(getComputedStyle(el).opacity) });
        if (performance.now() - start < 3200) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    return rows;
  });
  await page.getByRole('button', { name: 'Scroll test' }).click();
  const rows = await scrollSamples;
  // From the moment the test puts the element below the canvas. While it is partly on
  // screen but under the trigger point, it must be invisible; and there must be such frames.
  const test = rows.slice(
    Math.max(
      0,
      rows.findIndex((r) => r.shown === 0),
    ),
  );
  const rising = test.filter((r) => r.shown > 0 && r.shown < 0.25);
  const hiddenWhileOut = rising.length > 0 && rising.every((r) => r.opacity < 0.05);
  const startedBelow = test.some((r) => r.shown === 0 && r.opacity < 0.05);
  const firstVisible = test.find((r) => r.shown > 0 && r.opacity >= 0.05);
  check(
    'Scroll test brings the element up from below, still invisible until 30% of it shows',
    startedBelow && hiddenWhileOut && rows.at(-1).opacity > 0.99 && rows.at(-1).shown > 0.9,
    `started below hidden: ${startedBelow}; hidden while under 25% shown: ${hiddenWhileOut}; first visible at ${firstVisible ? (firstVisible.shown * 100).toFixed(0) + '% shown' : 'never'}; ends ${(rows.at(-1).shown * 100).toFixed(0)}% shown at opacity ${rows.at(-1).opacity}`,
  );
  check('the scroll test writes nothing to the file', readFileSync(pageFile, 'utf8') === animated);
  // How the element LOOKS (its computed style), which is what a preview must preserve.
  const look = `(() => { const c = getComputedStyle((${target})()); return c.opacity + ' | ' + c.transform; })()`;
  // Wait for the entrance spring to come fully to rest before taking the "before" picture.
  let lookBefore = await page.evaluate(look);
  for (let still = 0; still < 6;) {
    await page.waitForTimeout(150);
    const now = await page.evaluate(look);
    still = now === lookBefore ? still + 1 : 0;
    lookBefore = now;
  }
  await page.getByRole('button', { name: 'Replay In view effect' }).click();
  const dipped = await page
    .waitForFunction(`Number(getComputedStyle((${target})()).opacity) < 0.9`, null, {
      timeout: 3000,
      polling: 'raf',
    })
    .then(
      () => true,
      () => false,
    );
  check('Replay plays the effect on the real element (it starts from transparent)', dipped);
  let lookAfter = '';
  for (let i = 0; i < 80; i++) {
    await page.waitForTimeout(100);
    lookAfter = await page.evaluate(look);
    if (lookAfter === lookBefore && i > 12) break;
  }
  check(
    'and leaves the element looking exactly as it did',
    lookAfter === lookBefore && lookBefore.startsWith('1 |'),
    `${lookBefore} -> ${lookAfter}`,
  );
  check('previewing writes nothing to the file', readFileSync(pageFile, 'utf8') === animated);

  // Editing the states directly.
  const prop = (line) => fileHas(line);
  await page.getByLabel('From Move Y', { exact: true }).fill('40');
  check(
    'changing a From value rewrites it in place',
    await prop('initial={{ opacity: 0, y: 40 }}'),
  );
  await page.getByLabel('Add property to From').selectOption('scale');
  await page.waitForTimeout(400);
  await page.getByLabel('From Scale', { exact: true }).fill('0.9');
  check(
    'an added property is written in the fixed key order',
    await prop('initial={{ opacity: 0, y: 40, scale: 0.9 }}'),
  );
  await page.getByRole('button', { name: 'Remove Move Y from To' }).click();
  check('removing a property from To leaves the rest', await prop('whileInView={{ opacity: 1 }}'));
  check(
    'the last property of To cannot be removed',
    await page
      .getByRole('button', { name: 'Remove Opacity from To' })
      .waitFor({ state: 'detached', timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await page.getByLabel('Add property to To').selectOption('backgroundColor');
  await page.waitForTimeout(400);
  const fill = page.getByLabel('To Fill', { exact: true });
  await fill.fill('not a colour');
  await fill.press('Enter');
  await page.getByText('is not a valid background-color value').waitFor({ timeout: 5000 });
  check('an invalid colour is refused', !readFileSync(pageFile, 'utf8').includes('not a colour'));
  await fill.fill('#0af');
  await fill.press('Enter');
  check(
    'a valid colour is written',
    await prop("whileInView={{ opacity: 1, backgroundColor: '#0af' }}"),
  );
  await shot('effects');

  await page.getByRole('button', { name: 'Fade', exact: true }).click();
  check(
    'a preset rewrites the states and timing in place',
    (await fileHas('initial={{ opacity: 0 }}')) &&
      (await fileHas("transition={{ type: 'tween', duration: 0.5, ease: 'easeOut' }}")) &&
      !readFileSync(pageFile, 'utf8').includes('y: 24'),
  );

  // Dragging a curve handle writes a cubic bezier.
  const handle = page.locator('[data-handle="1"]');
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y - 30, { steps: 6 });
  await page.mouse.up();
  check(
    'dragging a curve handle writes a cubic bezier ease',
    await fileHas(/ease: \[0\.\d+, 0\.\d+, 0\.58, 1\]/),
  );
  await shot('curve-drag');
  await page.getByLabel('Easing', { exact: true }).selectOption('easeOut');
  check('a named easing replaces the curve', await fileHas("ease: 'easeOut'"));

  // Saving the effect as the project's own preset.
  const presetsPath = path.join(root, 'openstudio/presets.ts');
  await page.getByRole('button', { name: 'Save as preset…' }).click();
  await page.getByLabel('Preset name').fill('Soft fade');
  await page.getByLabel('Preset name').press('Enter');
  let saved = '';
  for (let i = 0; i < 80 && !saved.includes("id: 'soft-fade'"); i++) {
    await page.waitForTimeout(100);
    saved = existsSync(presetsPath) ? readFileSync(presetsPath, 'utf8') : '';
  }
  check(
    'Save as preset writes openstudio/presets.ts as plain data',
    saved.includes("id: 'soft-fade'") && saved.includes("name: 'Soft fade'"),
  );
  check(
    'and the preset appears beside the built-ins',
    await page
      .getByRole('button', { name: 'Soft fade', exact: true })
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await shot('user-preset');
  writeFileSync(presetsPath, saved.replace("name: 'Soft fade'", "name: 'Softer fade'"));
  check(
    'a hand edit to the presets file shows in the panel',
    await page
      .getByRole('button', { name: 'Softer fade', exact: true })
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  rmSync(path.join(root, 'openstudio'), { recursive: true, force: true });

  await page.getByRole('button', { name: 'Add effect' }).click();
  await page.getByRole('button', { name: 'Hover', exact: true }).click();
  check(
    'a hover effect is added beside it with its own transition',
    await fileHas(
      "whileHover={{ scale: 1.04, transition: { type: 'spring', duration: 0.6, bounce: 0.2 } }}",
    ),
  );
  // 2.16: Hold state. The hover state stays on the element (a replay would let it go after
  // half a second), follows edits, and lets go when released.
  const gridScale = () =>
    page.evaluate(() => {
      const el = document
        .querySelector('iframe[data-frame]')
        ?.contentDocument?.querySelector('main > section.grid');
      return new DOMMatrixReadOnly(
        getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform,
      ).a;
    });
  const scaleBecomes = async (value) => {
    let now = 0;
    for (let i = 0; i < 40; i++) {
      now = await gridScale();
      if (Math.abs(now - value) < 0.005) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  await page.getByRole('button', { name: 'Hold state' }).click();
  // What happens after the press, every 200 ms: told on a failure, to find the cause.
  const holdTrace = [];
  for (let i = 0; i < 10; i++) {
    holdTrace.push(
      await page.evaluate(() => {
        const frame = document.querySelector('iframe[data-frame]');
        const win = frame?.contentWindow;
        const el = frame?.contentDocument?.querySelector('main > section.grid');
        // A document that has reloaded loses this mark.
        const fresh = win && !win.__traceMark;
        if (win) win.__traceMark = true;
        const pin = document.querySelector('button[aria-label="Hold state"]');
        const t = el ? getComputedStyle(el).transform : 'no element';
        return `${t === 'none' ? '1' : (t.match(/matrix\(([^,]+)/)?.[1] ?? t)}${fresh ? ' new-doc' : ''}${win?.Motion ? '' : ' no-motion'} pin=${pin?.getAttribute('aria-pressed')}`;
      }),
    );
    await page.waitForTimeout(200);
  }
  const holdOk = await scaleBecomes(1.04);
  check(
    'Hold state keeps the hover look on the element, long after a replay would end',
    holdOk,
    `scale ${(await gridScale()).toFixed(3)}${holdOk ? '' : `; after the press: ${holdTrace.join(' | ')}`}`,
  );
  await page.getByLabel('While active Scale', { exact: true }).fill('1.1');
  check('editing a held state moves it on the element at once', await scaleBecomes(1.1));
  await page.getByRole('button', { name: 'Hold state' }).click();
  check('releasing it puts the element back as it was', await scaleBecomes(1));
  await page.getByLabel('While active Scale', { exact: true }).fill('1.04');
  await fileHas(
    "whileHover={{ scale: 1.04, transition: { type: 'spring', duration: 0.6, bounce: 0.2 } }}",
  );
  check(
    'the spring graph is sampled from Motion and settles at its duration',
    await page
      .getByText('Settles at 600 ms')
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await shot('spring-graph');
  const effectLines = readFileSync(pageFile, 'utf8')
    .split('\n')
    .filter((l) => /^ {8}(initial|whileInView|viewport|whileHover|transition)=/.test(l));
  check(
    'props are in the fixed order',
    effectLines.map((l) => l.trim().split('=')[0]).join(' ') ===
      'initial whileInView viewport whileHover transition',
  );

  // Hover and press style states (2.24): a shadow, through the Lift preset.
  await page.getByRole('button', { name: 'Lift', exact: true }).click();
  check(
    'a hover can change the shadow, written inside whileHover with its transition',
    await fileHas(
      /whileHover=\{\{\s*y: -4,\s*boxShadow: '0 12px 24px rgba\(0, 0, 0, 0\.12\)',\s*transition: \{ type: 'spring', duration: 0\.3, bounce: 0 \},?\s*\}\}/,
    ),
  );
  await page.getByRole('button', { name: 'Remove Hover effect' }).click();
  // Wait for the hover prop to leave the file, then look at what remains.
  for (let i = 0; i < 80 && readFileSync(pageFile, 'utf8').includes('whileHover'); i++) {
    await page.waitForTimeout(100);
  }
  const afterRemove = readFileSync(pageFile, 'utf8');
  check(
    'removing one effect leaves the other',
    !afterRemove.includes('whileHover') && afterRemove.includes('whileInView'),
  );
  // Stagger the grid's cards: a .map() list in a Server Component file (ADR-007 option B).
  const staggerGroup = page.getByRole('radiogroup', { name: 'Stagger children' });
  // With Hover gone, In view is the only effect, so the panel shows it with no tabs. Wait
  // for the panel to get there rather than reading it straight after the file changed.
  await page.getByRole('tab', { name: 'Hover', exact: true }).waitFor({ state: 'detached' });
  await staggerGroup.waitFor({ timeout: 15000 });
  await staggerGroup.getByRole('radio', { name: 'Stagger' }).click();
  check(
    'stagger writes staggerChildren on the parent of a server-rendered list',
    (await fileHas('variants={{ visible: { transition: { staggerChildren: 0.1 } } }}')) &&
      (await fileHas('initial="hidden"')) &&
      (await fileHas('whileInView="visible"')),
  );
  check(
    'and variants on the one element the .map() returns',
    (await fileHas(
      /<motion\.article\s+key=\{feature\.title\}[\s\S]*?variants=\{\{\s*hidden: \{ opacity: 0 \}/,
    )) && (readFileSync(pageFile, 'utf8').match(/<motion\.article/g) ?? []).length === 1,
  );
  // Replay once hot reload has brought the stagger into the frame: the cards then start
  // hidden or have finished, with an opacity of Motion's on each.
  await page.waitForFunction(
    () => {
      const cards = document
        .querySelector('iframe[data-frame]')
        ?.contentDocument?.querySelectorAll('main > section.grid > article');
      return cards?.length === 3 && [...cards].every((c) => c.style.opacity !== '');
    },
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(1500); // let the entrance itself finish
  await page.getByRole('button', { name: 'Replay In view effect' }).click();
  check(
    'replay plays the stagger on the cards, not the grid',
    await page
      .waitForFunction(
        () => {
          const doc = document.querySelector('iframe[data-frame]')?.contentDocument;
          const cards = doc
            ? Array.from(doc.querySelectorAll('main > section.grid > article'))
            : [];
          const op = cards.map((c) => Number(getComputedStyle(c).opacity));
          // Mid-stagger the first card is further along than the last.
          return op.length === 3 && op[0] > op[2];
        },
        null,
        { timeout: 5000, polling: 'raf' },
      )
      .then(
        () => true,
        () => false,
      ),
  );
  await shot('stagger');
  // Rendered by .map(), so its Layers row is selectable but not draggable.
  await page.locator('[data-layer="motion.article"]').first().click();
  await page.getByText("Its entrance comes from its parent's stagger.").waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Add effect' }).click();
  await page.getByRole('button', { name: 'Hover', exact: true }).waitFor({ timeout: 5000 });
  check(
    'a staggered child says where its entrance is edited, and offers only Hover and Press',
    (await page.getByRole('button', { name: 'Appear', exact: true }).count()) === 0 &&
      (await page.getByRole('button', { name: 'In view', exact: true }).count()) === 0 &&
      (await page.getByRole('button', { name: 'Press', exact: true }).count()) === 1,
  );
  await page.getByRole('button', { name: 'Edit it on the parent' }).click();
  await page
    .getByRole('heading', { name: 'motion.section', exact: true })
    .waitFor({ timeout: 5000 });
  await staggerGroup.getByRole('radio', { name: 'Off' }).click();
  for (let i = 0; i < 80 && readFileSync(pageFile, 'utf8').includes('variants'); i++) {
    await page.waitForTimeout(100);
  }
  const unstaggered = readFileSync(pageFile, 'utf8');
  check(
    'turning stagger off puts the effect back on the grid and frees the cards',
    !unstaggered.includes('variants') &&
      !unstaggered.includes('motion.article') &&
      unstaggered.includes("transition={{ type: 'tween', duration: 0.5, ease: 'easeOut' }}"),
  );

  await page.getByRole('button', { name: 'Remove In view effect' }).click();
  check(
    'removing the last effect restores the file byte for byte, import included',
    await fileBecomes(original),
  );
  await page.getByRole('heading', { name: 'section', exact: true }).waitFor({ timeout: 15000 });

  console.log('Motion layer');
  await row('Counter').click();
  await page
    .getByRole('heading', { name: 'Counter', exact: true })
    .first()
    .waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Add effect' }).click();
  await page.getByRole('button', { name: /^Appear/ }).click();
  const layerDialog = page.getByRole('dialog', { name: 'Wrap in a motion layer' });
  check(
    'a component asks before it is wrapped, and says it adds an element',
    (await layerDialog.getByText('This adds one element to the page.').count()) === 1 &&
      readFileSync(pageFile, 'utf8') === original,
  );
  await shot('layer-dialog');
  await layerDialog.getByRole('button', { name: 'Wrap and add Appear' }).click();
  check(
    'it wraps the instance in a motion.div that carries the effect',
    await fileHas(
      /<motion\.div\n\s+initial=\{\{ opacity: 0 \}\}\n\s+animate=\{\{ opacity: 1 \}\}\n[^<]*>\n\s+<Counter \/>\n\s+<\/motion\.div>/,
    ),
  );
  await page.getByRole('heading', { name: 'motion.div', exact: true }).waitFor({ timeout: 15000 });
  check('and selects the wrapper, where the effect lives', true);
  await page.keyboard.press('Control+z');
  check('one undo takes the wrapper away', await fileBecomes(original));

  console.log('Scroll effect');
  await row('section').click();
  await tab('Animate');
  await page.getByRole('button', { name: 'Add effect' }).click();
  await page.getByRole('button', { name: /^Scroll/ }).click();
  const scrollDialog = page.getByRole('dialog', { name: 'Wrap in a motion layer' });
  await scrollDialog.getByText('Wrap in a scroll effect?').waitFor({ timeout: 5000 });
  check(
    'Scroll asks before wrapping, and writes nothing yet',
    readFileSync(pageFile, 'utf8') === original,
  );
  await scrollDialog.getByRole('button', { name: 'Wrap and add Scroll' }).click();
  const sharedScroll = path.join(root, 'components/openstudio/ScrollEffect.tsx');
  check(
    'it wraps the element in ScrollEffect, imported the way the page imports',
    (await fileHas("import { ScrollEffect } from '@/components/openstudio/ScrollEffect';")) &&
      (await fileHas(/<ScrollEffect\n\s+from=\{\{ y: 40 \}\}\n\s+to=\{\{ y: -40 \}\}/)) &&
      existsSync(sharedScroll),
  );
  check(
    'the page runs it: Motion drives the wrapper as the page scrolls',
    await page
      .waitForFunction(
        () => {
          const grid = document
            .querySelector('iframe[data-frame]')
            ?.contentDocument?.querySelector('main section.grid');
          return !!grid && /translate|matrix/.test(grid.parentElement?.style.transform ?? '');
        },
        null,
        { timeout: 60000 },
      )
      .then(
        () => true,
        () => false,
      ),
  );
  await page.getByLabel('Scroll effect starts when').selectOption('start center');
  check(
    'changing where it starts rewrites only that offset',
    await fileHas("offset={['start center', 'end start']}"),
  );
  await shot('scroll');
  await page.getByRole('button', { name: 'Remove Scroll effect' }).click();
  check('removing it unwraps the element byte for byte', await fileBecomes(original));
  check('the shared component stays for other scroll effects', existsSync(sharedScroll));

  console.log('Code panel and wrap');
  await row('Counter').click();
  await tab('Code');
  const counterAt = original.slice(0, original.indexOf('<Counter')).split('\n').length;
  await page.locator('[data-code]').waitFor({ timeout: 10000 });
  check(
    'the code panel shows the exact source and line',
    (await page.locator('[data-code]').textContent()) === '<Counter />' &&
      (await page.getByText('app/page.tsx:' + counterAt, { exact: true }).count()) === 1,
  );
  await tab('Design');
  await page.getByRole('button', { name: 'Wrap in stack' }).click();
  check(
    'Wrap in stack puts a flex container around the element',
    await fileBecomes(
      original.replace(
        counterLine,
        '      <div className="flex flex-col gap-4">\n        <Counter />\n      </div>\n',
      ),
    ),
  );
  await page.getByRole('heading', { name: 'div', exact: true }).waitFor({ timeout: 15000 });
  check('the selection moves to the new container', true);
  await undoFromCanvas();
  check('undo unwraps it', await fileBecomes(original));

  console.log('Inline text');
  const heroFile = path.join(root, 'components/Hero.tsx');
  const heroOriginal = readFileSync(heroFile, 'utf8');
  const heroBecomes = async (expected) => {
    for (let i = 0; i < 80; i++) {
      if (readFileSync(heroFile, 'utf8') === expected) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  const tagline = 'Design and animate on the real app.';
  await desktop.getByText(tagline).first().dblclick();
  await page.keyboard.type('Edited on the canvas');
  await page.keyboard.press('Enter');
  check(
    'double-click, type, Enter rewrites the text in the component file',
    await heroBecomes(heroOriginal.replace(tagline, 'Edited on the canvas')),
  );
  await desktop.getByText('Edited on the canvas').nth(1).waitFor({ timeout: 30000 });
  check('both uses of the component show the new text', true);
  await undoFromCanvas();
  check('undo restores the component file', await heroBecomes(heroOriginal));

  await desktop.getByText(tagline).first().waitFor({ timeout: 30000 });
  await desktop.getByText(tagline).first().dblclick();
  await page.keyboard.type('Thrown away');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  check(
    'Escape cancels an edit',
    readFileSync(heroFile, 'utf8') === heroOriginal &&
      (await desktop.getByText(tagline).count()) === 2,
  );

  await desktop.locator('article h3').first().dblclick();
  await page.getByText('Only plain text can be edited here').waitFor({ timeout: 5000 });
  check(
    'text that comes from data is refused with a reason',
    readFileSync(pageFile, 'utf8') === original,
  );

  console.log('Text inside a component (its props, on the copy clicked)');
  const editInPlace = async (target, text) => {
    // Typed at once, as a person would: nothing may be lost while the copy is looked up.
    await target.dblclick();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  await editInPlace(desktop.locator('h1').nth(1), 'Only this one');
  check(
    'double-clicking text that comes from a prop writes it on that copy only',
    await fileBecomes(original.replace('Same component, used twice', 'Only this one')),
  );
  const heroNow = readFileSync(heroFile, 'utf8');
  check(
    "the component's own file is untouched",
    heroNow === heroOriginal,
    heroNow === heroOriginal ? '' : heroNow,
  );
  await undoFromCanvas();
  check('undo takes it back', await fileBecomes(original));

  // One click on anything inside a component shows the props of that copy.
  await desktop.locator('h1').nth(1).click();
  await tab('Design');
  const titleField = page.getByLabel('Title', { exact: true });
  await titleField.waitFor({ timeout: 10000 });
  await shot('copy-props');
  await titleField.fill('From the panel');
  await titleField.blur();
  check(
    'clicking inside a component shows its props, and they write to that copy',
    await fileBecomes(original.replace('Same component, used twice', 'From the panel')),
  );
  await undoFromCanvas();
  check('and undo takes that back', await fileBecomes(original));

  console.log('Blocks');
  const { BLOCKS } = await import('@openstudio/ui');
  const { printNewNode } = await import('@openstudio/next');
  await page.locator('[data-layer="main"]').first().click();
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await insertGroup.getByRole('radio', { name: 'Library' }).click();
  await insertGroup.getByRole('button', { name: 'Add Hero', exact: true }).click();
  check(
    'Insert writes a block into the page as plain markup',
    await pageBecomes((c) => c.includes('Now in public alpha') && !c.includes('components/ui')),
  );
  await undoFromCanvas();
  check('one undo takes the block out', await fileBecomes(original));

  // Every text of every block, typed over on the canvas of a real page.
  const blocksFile = path.join(root, 'app/blocks/page.tsx');
  mkdirSync(path.dirname(blocksFile), { recursive: true });
  writeFileSync(
    blocksFile,
    `export default function Page() {
  return (
    <main>
${BLOCKS.map((b) => '      ' + printNewNode(b.node, '      ', '  ', '\n')).join('\n')}
    </main>
  );
}
`,
  );
  await page.getByRole('button', { name: 'All pages' }).click();
  await page.reload();
  await page.getByText('/blocks', { exact: true }).first().click();
  await desktop
    .locator('main > *')
    .nth(BLOCKS.length - 1)
    .waitFor({ timeout: 120000 });
  // Next.js sometimes misses the classes of a page created within a moment of another save
  // (the undo above), and `hidden md:flex` then hides the navbar's links. Seen with plain
  // `next dev`, 4 of 24 pages (2026-12-13): editing or reloading that page does not help,
  // saving a file it already watches does.
  const links = desktop.locator('main > header nav a').nth(1);
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(2000);
    if (await links.isVisible()) break;
    console.log('  info Next.js missed the new page’s classes; saving another file');
    writeFileSync(pageFile, `${readFileSync(pageFile, 'utf8')}\n`);
  }
  writeFileSync(pageFile, original);
  const refused = [];
  let edited = 0;
  const textsOf = (node) => [
    ...(node.text === undefined ? [] : [node]),
    ...(node.children ?? []).flatMap(textsOf),
  ];
  for (const [i, b] of BLOCKS.entries()) {
    for (const [n, { tag, text }] of textsOf(b.node).entries()) {
      const value = `${b.name} text ${n}`;
      const block = desktop.locator('main > *').nth(i);
      const el = b.node.text === undefined ? block.getByText(text, { exact: true }).first() : block;
      // An answer is reached by opening its question, with a click as on the live page.
      if (tag === 'p' && b.id === 'faq' && !(await el.isVisible()))
        await block
          .locator('summary')
          .nth((n - 2) / 2)
          .click();
      let why = 'not written';
      const done = await editInPlace(el, value).then(
        async () => {
          for (let k = 0; k < 80; k++) {
            if (readFileSync(blocksFile, 'utf8').includes(value)) return true;
            await page.waitForTimeout(100);
          }
          return false;
        },
        async (error) => {
          const look = await el
            .evaluate(
              (e) => {
                const shown = (x) => getComputedStyle(x).display;
                return `${shown(e)} in ${shown(e.parentElement)}, frame ${innerWidth}px`;
              },
              null,
              { timeout: 2000 },
            )
            .catch(() => 'not on the page');
          why = `${String(error).split('\n')[0]} [${look}]`;
          return false;
        },
      );
      if (done) {
        edited++;
        await desktop.getByText(value, { exact: true }).first().waitFor({ timeout: 30000 });
      } else refused.push(`${value}: ${why}`);
    }
  }
  check(
    'every text of every block is typed over on the canvas',
    refused.length === 0 && edited > 30,
    `${edited} edited${refused.length ? '; refused: ' + refused.join(', ') : ''}`,
  );
  await shot('blocks');

  console.log('New page');
  await page.getByRole('button', { name: 'All pages' }).click();
  await page.getByRole('button', { name: 'New page' }).click();
  await page.getByLabel('New page path').fill('Bad Path');
  await page.getByLabel('New page path').press('Enter');
  await page.getByText('Use lowercase letters').waitFor({ timeout: 5000 });
  check('an invalid path is refused', !existsSync(path.join(root, 'app/Bad Path')));
  await page.getByLabel('New page path').fill('/pricing');
  await page.getByLabel('New page path').press('Enter');
  await desktop.getByRole('heading', { name: 'Pricing' }).waitFor({ timeout: 90000 });
  check(
    'a new page is created, opened and rendered',
    existsSync(path.join(root, 'app/pricing/page.tsx')),
  );
  await page.getByRole('button', { name: 'All pages' }).click();
  check(
    'and is listed on the dashboard',
    (await page.getByRole('button', { name: /app\/pricing\/page\.tsx/ }).count()) === 1,
  );

  check('no uncaught errors in the studio', errors.length === 0, errors.join('; '));
  if (appErrors.length > 0)
    console.log(`  note the app itself threw: ${[...new Set(appErrors)].join('; ')}`);
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  writeFileSync(pageFile, original);
  await browser?.close();
  await engine?.stop();
}

console.log(failed ? 'Studio check FAILED.' : 'Studio check passed.');
process.exit(failed ? 1 : 0);
