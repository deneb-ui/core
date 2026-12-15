const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  CUSTOMER_INPUTS_CSS,
  CUSTOMER_INPUTS_FORM_ATTRIBUTE,
  beginSubmit,
  planCustomerInputSubmission,
  readSiteInstanceId,
  readApiBaseUrl,
  sortCustomerInputFields,
  submitCustomerInput,
  uploadCustomerArtwork,
} = require('../../../dist/customer-inputs/model.js');

const contact = {
  customerName: 'Nethmi Silva',
  customerEmail: 'nethmi@example.com',
  customerPhone: '+94 77 123 4567',
};

const published = {
  preview: false,
  inFlight: false,
  siteInstanceId: 'site_123',
  baseUrl: 'https://api.fivora.site/',
};

function plan(mode, draft, overrides = {}) {
  return planCustomerInputSubmission({
    ...published,
    ...overrides,
    mode,
    draft: { ...contact, ...draft },
  });
}

describe('CustomerInputs submission planning', () => {
  it('builds a customization request for the public customization endpoint', () => {
    const result = plan('customization', {
      title: 'Custom tee',
      details: 'A black shirt with a small chest print.',
      fields: [
        { key: 'size', type: 'select', label: 'Size', required: true, order: 2 },
        { key: 'colour', type: 'text', label: 'Colour', required: true, order: 0 },
      ],
      fieldValues: { size: 'M', colour: 'Black' },
    });

    assert.equal(result.ok, true);
    assert.equal(result.url, 'https://api.fivora.site/site-submissions/customization');
    assert.deepEqual(result.body.businessDetails, { colour: 'Black', size: 'M' });
    assert.equal(result.body.siteInstanceId, 'site_123');
    assert.equal('shopId' in result.body, false);
    assert.equal('userId' in result.body, false);
    assert.equal('customerId' in result.body, false);
  });

  it('builds a requirement list and keeps the requirement items', () => {
    const result = plan('requirements', {
      title: 'Office chairs',
      details: 'Need seating for a new studio.',
      items: ['  Task chair  ', '', 'Stool'],
    });

    assert.equal(result.ok, true);
    assert.equal(result.url, 'https://api.fivora.site/site-submissions/requirements');
    assert.deepEqual(result.body.items, ['Task chair', 'Stool']);
  });

  it('builds a review without publishing it from the browser', () => {
    const result = plan('reviews', {
      rating: 5,
      comment: 'The print quality was excellent.',
    });

    assert.equal(result.ok, true);
    assert.equal(result.url, 'https://api.fivora.site/site-submissions/reviews');
    assert.equal(result.body.rating, 5);
    assert.equal(result.body.comment, 'The print quality was excellent.');
    assert.equal('businessDetails' in result.body, false);
    assert.equal('status' in result.body, false);
  });

  it('renders configured fields in order', () => {
    const ordered = sortCustomerInputFields([
      { key: 'later', type: 'text', label: 'Later', order: 5 },
      { key: 'first', type: 'text', label: 'First', order: 0 },
      { key: 'middle', type: 'text', label: 'Middle' },
    ]);
    assert.deepEqual(ordered.map((field) => field.key), ['first', 'middle', 'later']);
  });

  it('preserves text, number, radio, and checkbox values', () => {
    const result = plan('customization', {
      title: 'Custom tee',
      details: 'Print on the back.',
      fields: [
        { key: 'quantity', type: 'number', label: 'Quantity', required: true },
        { key: 'fit', type: 'radio', label: 'Fit', required: true, options: [{ label: 'Regular', value: 'regular' }] },
        {
          key: 'extras',
          type: 'checkbox',
          label: 'Extras',
          options: [
            { label: 'Tag', value: 'tag' },
            { label: 'Gift box', value: 'box' },
          ],
        },
        { key: 'notes', type: 'textarea', label: 'Notes' },
      ],
      fieldValues: {
        quantity: '12',
        fit: 'regular',
        extras: ['tag', 'box'],
        notes: '   ',
      },
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.body.businessDetails, {
      quantity: 12,
      fit: 'regular',
      extras: 'tag, box',
    });
  });

  it('requires the contact fields and a valid email', () => {
    const missing = plan('reviews', { customerName: 'A', customerEmail: 'not-an-email', customerPhone: '123', rating: 4, comment: 'Good work' });
    assert.equal(missing.ok, false);
    assert.equal(missing.blocked, 'validation');
    assert.match(missing.errors.customerName, /name/i);
    assert.match(missing.errors.customerEmail, /email/i);
    assert.match(missing.errors.customerPhone, /phone/i);
  });

  it('requires a rating, a comment, a title, details, and at least one requirement', () => {
    const review = plan('reviews', { rating: 0, comment: 'x' });
    assert.equal(review.ok, false);
    assert.ok(review.errors.rating);
    assert.ok(review.errors.comment);

    const request = plan('customization', { title: 'A', details: 'tiny' });
    assert.equal(request.ok, false);
    assert.ok(request.errors.title);
    assert.ok(request.errors.details);

    const requirements = plan('requirements', {
      title: 'Chairs',
      details: 'Need seating for the studio.',
      items: ['   '],
    });
    assert.equal(requirements.ok, false);
    assert.match(requirements.errors.items, /at least one/i);
  });

  it('requires configured fields and rejects an invalid custom field', () => {
    const result = plan('customization', {
      title: 'Custom tee',
      details: 'Print on the back.',
      fields: [{ key: 'size', type: 'text', label: 'Size', required: true }],
      fieldValues: {},
    });
    assert.equal(result.ok, false);
    assert.match(result.errors['field:size'], /required/i);
  });

  it('does not submit during preview or while a request is already being sent', () => {
    const preview = plan('reviews', { rating: 5, comment: 'Lovely print.' }, { preview: true });
    assert.equal(preview.ok, false);
    assert.equal(preview.blocked, 'preview');

    const inFlight = plan('reviews', { rating: 5, comment: 'Lovely print.' }, { inFlight: true });
    assert.equal(inFlight.ok, false);
    assert.equal(inFlight.blocked, 'in-flight');

    const lock = { current: false };
    assert.equal(beginSubmit(lock), true);
    assert.equal(beginSubmit(lock), false);
  });

  it('stops when the published website id or API address is missing', () => {
    const missingSite = plan('reviews', { rating: 5, comment: 'Lovely print.' }, { siteInstanceId: '  ' });
    assert.equal(missingSite.blocked, 'missing-site');

    const missingApi = plan('reviews', { rating: 5, comment: 'Lovely print.' }, { baseUrl: '' });
    assert.equal(missingApi.blocked, 'missing-api');
  });

  it('reads only the site instance id from website data', () => {
    assert.equal(
      readSiteInstanceId({ shop: { id: 'shop-from-browser' }, siteInstance: { id: 'site_123' } }),
      'site_123',
    );
    assert.equal(readSiteInstanceId({ shop: { id: 'shop-from-browser' } }), null);
  });

  it('takes the public API address from site data and fails closed when it is absent', () => {
    assert.equal(readApiBaseUrl({ api: { baseUrl: ' https://api.test.invalid/ ' } }), 'https://api.test.invalid/');
    assert.equal(readApiBaseUrl({}), null);
    const missing = plan('reviews', { rating: 5, comment: 'Great work.' }, { baseUrl: readApiBaseUrl({}) });
    assert.equal(missing.blocked, 'missing-api');
    assert.match(missing.message, /submission address/i);
  });

  it('uses entered contact values and configurable field validation', () => {
    const result = plan('customization', {
      customerName: '  Actual   Buyer ',
      customerEmail: 'BUYER@EXAMPLE.TEST',
      customerPhone: '+1 555 010 2020',
      title: 'Printed shirt',
      details: 'Print the supplied artwork.',
      fields: [{ key: 'quantity', type: 'number', label: 'Quantity', required: true,
        validation: { min: 10, message: 'Order at least ten.' } }],
      fieldValues: { quantity: 3 },
    });
    assert.equal(result.blocked, 'validation');
    assert.equal(result.errors['field:quantity'], 'Order at least ten.');
    const valid = plan('customization', {
      customerName: '  Actual   Buyer ',
      customerEmail: 'BUYER@EXAMPLE.TEST',
      customerPhone: '+1 555 010 2020',
      title: 'Printed shirt',
      details: 'Print the supplied artwork.',
      fields: [{ key: 'quantity', type: 'number', label: 'Quantity', required: true,
        validation: { min: 10 } }],
      fieldValues: { quantity: 12 },
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.body.customerName, 'Actual Buyer');
    assert.equal(valid.body.customerEmail, 'buyer@example.test');
    assert.equal(valid.body.customerPhone, '+1 555 010 2020');
  });

  it('uses configured validation messages without changing default consumers', () => {
    const result = plan('reviews', { customerEmail: 'bad', rating: 5, comment: 'Great work.' },
      { validationMessages: { customerEmail: 'Use your work email.' } });
    assert.equal(result.errors.customerEmail, 'Use your work email.');
    const defaultResult = plan('reviews', { customerEmail: 'bad', rating: 5, comment: 'Great work.' });
    assert.match(defaultResult.errors.customerEmail, /valid email/i);
  });

  it('keeps the form out of the general contact-form script and stacks the button on a phone', () => {
    assert.equal(CUSTOMER_INPUTS_FORM_ATTRIBUTE, 'data-fivora-contact-disabled');
    assert.match(CUSTOMER_INPUTS_CSS, /@media \(max-width: 640px\)/);
    assert.match(CUSTOMER_INPUTS_CSS, /\.deneb-customer-inputs-submit \{\s*width: 100%;/);
  });
});

describe('CustomerInputs submission requests', () => {
  it('posts JSON and reports success without creating an account payload', async () => {
    const calls = [];
    const result = await submitCustomerInput({
      ...published,
      mode: 'customization',
      draft: { ...contact, title: 'Custom tee', details: 'A black shirt with a small chest print.' },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return { ok: true, json: async () => ({ accepted: true }) };
      },
    });

    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    const body = JSON.parse(calls[0].init.body);
    assert.deepEqual(Object.keys(body).sort(), [
      'customerEmail',
      'customerName',
      'customerPhone',
      'details',
      'siteInstanceId',
      'title',
    ]);
  });

  it('does not call the API in preview, when the site is missing, or for a second in-flight submit', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return { ok: true, json: async () => ({ accepted: true }) };
    };
    const draft = { ...contact, rating: 5, comment: 'Lovely print.' };

    const preview = await submitCustomerInput({ ...published, mode: 'reviews', draft, preview: true, fetchImpl });
    const missing = await submitCustomerInput({
      ...published,
      mode: 'reviews',
      draft,
      siteInstanceId: '',
      fetchImpl,
    });
    const duplicate = await submitCustomerInput({ ...published, mode: 'reviews', draft, inFlight: true, fetchImpl });

    assert.equal(preview.status, 'preview');
    assert.equal(missing.status, 'error');
    assert.equal(duplicate.status, 'ignored');
    assert.equal(calls, 0);
  });

  it('uploads artwork for the site instance and then sends only the server artwork id', async () => {
    const preview = await uploadCustomerArtwork({
      preview: true,
      siteInstanceId: 'site_123',
      baseUrl: 'https://api.fivora.site',
      file: { name: 'tee.png', type: 'image/png', size: 10 },
      uploadImpl: async () => {
        throw new Error('preview must not upload');
      },
    });
    assert.equal(preview.ok, false);

    const calls = [];
    const uploaded = await uploadCustomerArtwork({
      preview: false,
      siteInstanceId: 'site_123',
      baseUrl: 'https://api.fivora.site/',
      file: { name: 'tee.png', type: 'image/png', size: 10 },
      uploadImpl: async (url, body) => {
        calls.push({ url, siteInstanceId: body.get('siteInstanceId') });
        return { ok: true, json: async () => ({ artworkId: 'art12345678' }) };
      },
    });
    assert.equal(uploaded.ok, true);
    assert.equal(uploaded.artworkId, 'art12345678');
    assert.equal(calls[0].url, 'https://api.fivora.site/site-submissions/artwork');
    assert.equal(calls[0].siteInstanceId, 'site_123');

    const planned = plan('customization', {
      title: 'Custom tee',
      details: 'A black shirt with a small chest print.',
      artworkId: 'art12345678',
    });
    assert.equal(planned.ok, true);
    assert.equal(planned.body.artworkId, 'art12345678');
    assert.equal('shopId' in planned.body, false);
  });

  it('surfaces an API failure message', async () => {
    const result = await submitCustomerInput({
      ...published,
      mode: 'reviews',
      draft: { ...contact, rating: 4, comment: 'Good quality.' },
      fetchImpl: async () => ({
        ok: false,
        json: async () => ({ message: 'Published website not found.' }),
      }),
    });

    assert.equal(result.ok, false);
    assert.equal(result.status, 'error');
    assert.equal(result.message, 'Published website not found.');
  });
});

describe('CustomerInputs component wiring', () => {
  it('holds loading state and ignores duplicate submits in the shared hook', async () => {
    const react = require('react');
    const provider = require('../../../dist/SiteDataProvider.js');
    const originals = {
      useState: react.useState,
      useRef: react.useRef,
      useEffect: react.useEffect,
      useCallback: react.useCallback,
      useSiteData: provider.useSiteData,
      isPreviewValidation: provider.isPreviewValidation,
    };
    const states = [];
    let nextState = 0;
    let release;
    let calls = 0;
    try {
      react.useState = (initial) => {
        const index = nextState++;
        states[index] = initial;
        return [initial, (value) => {
          states[index] = typeof value === 'function' ? value(states[index]) : value;
        }];
      };
      react.useRef = (initial) => ({ current: initial });
      react.useEffect = () => {};
      react.useCallback = (callback) => callback;
      provider.useSiteData = () => ({ siteInstance: { id: 'published-test-site' }, api: { baseUrl: 'https://api.test.invalid' } });
      provider.isPreviewValidation = () => false;
      const { useCustomerInputSubmission } = require('../../../dist/customer-inputs/useCustomerInputSubmission.js');
      const hook = useCustomerInputSubmission({ fetchImpl: async () => {
        calls++;
        await new Promise((resolve) => { release = resolve; });
        return { ok: true };
      } });
      const draft = { ...contact, rating: 5, comment: 'Great work.' };
      const first = hook.submit('reviews', draft, 'Thanks');
      assert.equal(states[0], 'submitting');
      const second = await hook.submit('reviews', draft, 'Thanks');
      assert.equal(second.status, 'ignored');
      assert.equal(calls, 1);
      release();
      assert.equal((await first).status, 'success');
      assert.equal(states[0], 'success');
      assert.equal(states[1], 'Thanks');
    } finally {
      react.useState = originals.useState;
      react.useRef = originals.useRef;
      react.useEffect = originals.useEffect;
      react.useCallback = originals.useCallback;
      provider.useSiteData = originals.useSiteData;
      provider.isPreviewValidation = originals.isPreviewValidation;
    }
  });

  it('marks the form so the contact script ignores it and never sends a shop id', () => {
    const component = fs.readFileSync(
      path.join(__dirname, '../../../dist/customer-inputs/CustomerInputs.js'),
      'utf8',
    );
    const hook = fs.readFileSync(
      path.join(__dirname, '../../../dist/customer-inputs/useCustomerInputSubmission.js'),
      'utf8',
    );
    const model = fs.readFileSync(
      path.join(__dirname, '../../../dist/customer-inputs/model.js'),
      'utf8',
    );
    const index = fs.readFileSync(
      path.join(__dirname, '../../../dist/index.js'),
      'utf8',
    );
    assert.match(model, /data-fivora-contact-disabled/);
    assert.match(component, /CUSTOMER_INPUTS_FORM_ATTRIBUTE/);
    assert.match(component, /useCustomerInputSubmission/);
    assert.match(component, /allowArtwork/);
    assert.match(component, /unstyled/);
    assert.match(hook, /isPreviewValidation/);
    assert.match(hook, /readSiteInstanceId/);
    assert.match(hook, /uploadCustomerArtwork/);
    assert.match(index, /useCustomerInputSubmission/);
    assert.match(index, /CustomerInputs/);
    assert.equal(component.includes('shopId'), false);
    assert.equal(hook.includes('shopId'), false);
    assert.equal(model.includes('shopId'), false);
    assert.equal(component.includes('createUser'), false);
    assert.equal(hook.includes('createUser'), false);
  });

  it('rejects oversized or unsupported artwork files before uploading', async () => {
    let called = false;
    const wrongType = await uploadCustomerArtwork({
      preview: false,
      siteInstanceId: 'site_123',
      baseUrl: 'https://api.fivora.site',
      file: { name: 'script.svg', type: 'image/svg+xml', size: 120 },
      uploadImpl: async () => {
        called = true;
        return { ok: true, json: async () => ({ artworkId: 'art12345678' }) };
      },
    });
    const tooLarge = await uploadCustomerArtwork({
      preview: false,
      siteInstanceId: 'site_123',
      baseUrl: 'https://api.fivora.site',
      file: { name: 'huge.png', type: 'image/png', size: 9 * 1024 * 1024 },
      uploadImpl: async () => {
        called = true;
        return { ok: true, json: async () => ({ artworkId: 'art12345678' }) };
      },
    });
    assert.equal(wrongType.ok, false);
    assert.equal(tooLarge.ok, false);
    assert.equal(called, false);
  });
});
