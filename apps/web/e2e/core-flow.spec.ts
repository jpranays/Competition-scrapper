import { expect, test } from '@playwright/test';

/**
 * The core workflow: sign up → set preferences → submit an announcement → it is read,
 * matched and shown → save it → it appears in the tracker and on Today.
 */
// Each run gets its own dates and phone so duplicate detection doesn't (correctly) merge runs.
function uniqueAnnouncement(tag: string) {
  const day = 1 + Math.floor(Math.random() * 27);
  const phone = `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  const text = `Swar Utsav ${tag} Singing Competition
Open singing auditions for Bollywood and Marathi songs
Round 1 : Online Audition — send your video before ${day} February 2027
Grand Finale : ${day} March 2027 at Yashwantrao Chavan Natyagruha, Pune
Total prizes worth ₹1,00,000
Contact: ${phone}`;
  const deadline = new Date(Date.UTC(2027, 1, day)).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return { text, phone, deadline };
}

test('a singer can submit, find and track an opportunity', async ({ page }) => {
  const tag = `E2E${Date.now().toString(36)}`;
  const ann = uniqueAnnouncement(tag);
  await page.goto('/register');
  await page.getByLabel('Your name').fill('Meera Test');
  await page.getByLabel('Email').fill(`${tag.toLowerCase()}@example.com`);
  await page.getByLabel('Password').fill('a-strong-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  // Onboarding lands on preferences
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
  await page.getByRole('button', { name: 'Pune', exact: true }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preferences saved')).toBeVisible();

  // Submit pasted announcement text
  await page.goto('/submit');
  await page.getByLabel('Caption or details (optional)').fill(ann.text);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  const result = page.getByRole('link', { name: 'View opportunity' }).first();
  await expect(result).toBeVisible({ timeout: 30_000 });
  await result.click();

  // Detail page shows extracted facts without invented data
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`Swar Utsav ${tag}`);
  await expect(page.getByText(`Registration deadline ${ann.deadline}`)).toBeVisible();
  await expect(page.getByText('No registration link was published.')).toBeVisible();
  await expect(page.getByRole('link', { name: `${ann.phone.slice(0, 5)} ${ann.phone.slice(5)}` })).toHaveAttribute('href', `tel:+91${ann.phone}`);

  // Save it and find it in the tracker
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText(/Saved — we’ll remind you/)).toBeVisible();
  await page.goto('/tracker');
  await expect(page.getByRole('link', { name: new RegExp(`Swar Utsav ${tag}`) })).toBeVisible();

  // And search finds it in Discover
  await page.goto('/discover');
  await page.getByRole('searchbox', { name: 'Search opportunities' }).fill(tag);
  await page.getByRole('searchbox', { name: 'Search opportunities' }).press('Enter');
  await expect(page.getByText('1 opportunity')).toBeVisible();
});

test('protected pages redirect to sign-in', async ({ page }) => {
  await page.goto('/tracker');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
