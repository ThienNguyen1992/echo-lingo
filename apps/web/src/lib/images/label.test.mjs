// T027 (feature 007): the source line, the links and the text alternative of a picture.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { IMAGE_COPY } from './copy.ts';
import {
  creditLinks,
  imageAlt,
  imageLabel,
  LINK_REL,
  pictureSource,
  serviceLink,
} from './label.ts';

const stock = (extra = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'stock',
  provider: 'unsplash',
  url: 'https://images.unsplash.com/photo-1?w=1080',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  width: 4000,
  height: 2667,
  alt: 'Waves on a sandy beach',
  photographer: 'Lan Pham',
  photographerUrl: 'https://unsplash.com/@lanpham?utm_source=echolingo&utm_medium=referral',
  pageUrl: 'https://unsplash.com/photos/abc?utm_source=echolingo&utm_medium=referral',
  subject: 'My Khe beach',
  kept: true,
  ...extra,
});
const upload = { id: '22222222-2222-4222-8222-222222222222', kind: 'upload', kept: false };

describe('imageLabel', () => {
  it('names a real photo, its service and its photographer', () => {
    assert.equal(imageLabel(stock()), 'Ảnh thật · Unsplash · Lan Pham');
    assert.equal(
      imageLabel(stock({ provider: 'pexels', photographer: 'An' })),
      'Ảnh thật · Pexels · An',
    );
  });

  it("says 'Ảnh của bạn' for the learner's own photo", () => {
    assert.equal(imageLabel(upload), 'Ảnh của bạn');
  });
});

describe('serviceLink', () => {
  it('keeps the address exactly, referral parameters included', () => {
    const address = stock().photographerUrl;
    assert.equal(serviceLink(address), address);
    assert.match(serviceLink(address) ?? '', /utm_source=echolingo&utm_medium=referral/);
  });

  it('refuses anything that is not an https page of a photo service', () => {
    for (const bad of [
      'http://unsplash.com/@x',
      'https://evil.example/@x',
      'https://unsplash.com.evil.example/@x',
      'https://user:pw@unsplash.com/@x',
      'https://unsplash.com:8443/@x',
      'javascript:alert(1)',
      'not an address',
      '',
    ]) {
      assert.equal(serviceLink(bad), null, bad);
    }
  });

  it('opens links away from the page without sending it along', () => {
    assert.equal(LINK_REL, 'noopener noreferrer');
  });
});

describe('creditLinks', () => {
  it('gives the service page and the photographer, null when one is unsafe', () => {
    const links = creditLinks(stock());
    assert.equal(links.service, stock().pageUrl);
    assert.equal(links.photographer, stock().photographerUrl);
    assert.equal(
      creditLinks(stock({ photographerUrl: 'https://evil.example/' })).photographer,
      null,
    );
  });
});

describe('imageAlt', () => {
  it("uses the service's description", () => {
    assert.equal(imageAlt(stock()), 'Waves on a sandy beach');
  });

  it('falls back to the subject, then to a plain word, when there is none', () => {
    assert.equal(imageAlt(stock({ alt: '   ' })), `${IMAGE_COPY.noDescription}: My Khe beach`);
    assert.equal(imageAlt(stock({ alt: '', subject: ' ' })), IMAGE_COPY.noDescription);
    assert.equal(imageAlt(upload), 'Ảnh của bạn');
  });
});

describe('pictureSource', () => {
  it('shows the large address alone and the small one when several share a row', () => {
    assert.equal(pictureSource(stock(), false), stock().url);
    assert.equal(pictureSource(stock(), true), stock().thumbUrl);
  });
});

describe('IMAGE_COPY', () => {
  it('is Vietnamese, trimmed and free of technical words', () => {
    for (const [key, text] of Object.entries(IMAGE_COPY)) {
      assert.ok(text.trim().length > 0, key);
      assert.equal(text, text.trim(), key);
      for (const technical of [/api/i, /quota/i, /error/i, /lỗi/i, /\b40\d\b/, /url/i]) {
        assert.doesNotMatch(text, technical, key);
      }
    }
  });
});
