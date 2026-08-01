import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { enrichCandidateContact } from "../lib/creator-discovery/contact/contact-agent.ts";
import {
  extractValidEmails,
  selectBestEmail,
} from "../lib/creator-discovery/contact/email-extractor.ts";
import { normalizeAndValidateEmail } from "../lib/creator-discovery/contact/email-validator.ts";
import { parseWebsiteDocument } from "../lib/creator-discovery/contact/website-parser.ts";

class StatementAdapter {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.values) ?? null;
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }
}

class ContactDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    this.database.exec(`
      CREATE TABLE creator_candidates (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        name TEXT,
        email TEXT,
        platform TEXT,
        profile_url TEXT,
        source TEXT
      )
    `);
  }

  prepare(sql) {
    return new StatementAdapter(this.database, sql);
  }

  candidate(values = {}) {
    const result = this.database
      .prepare(`
        INSERT INTO creator_candidates (name,email,platform,profile_url,source)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(
        values.name ?? "Dr Maya",
        values.email ?? null,
        values.platform ?? "YouTube",
        values.profileUrl ?? "https://www.youtube.com/channel/channel-1",
        values.source ?? "youtube-data-api-v3",
      );
    return Number(result.lastInsertRowid);
  }

  row(id) {
    return {
      ...this.database
        .prepare("SELECT * FROM creator_candidates WHERE id = ?")
        .get(id),
    };
  }
}

const emptyChannel = {
  url: "https://www.youtube.com/channel/channel-1",
  description: "",
  text: "",
  links: [],
};

test("finds a real email in YouTube description and preserves discovery source", async () => {
  const db = new ContactDb();
  const id = db.candidate();
  let laterSourceCalled = false;
  const result = await enrichCandidateContact(db, id, {
    youtubeDescription: async () =>
      "For business collaborations email Partnerships@MayaDental.com",
    channelDocument: async () => {
      laterSourceCalled = true;
      return emptyChannel;
    },
    googleSearch: async () => {
      laterSourceCalled = true;
      return [];
    },
  });

  assert.deepEqual(result, {
    candidateId: id,
    status: "enriched",
    email: "partnerships@mayadental.com",
    foundAt: "youtube_description",
  });
  assert.equal(laterSourceCalled, false);
  assert.equal(db.row(id).email, "partnerships@mayadental.com");
  assert.equal(db.row(id).source, "youtube-data-api-v3");
});

test("keeps email null when every source has no contact", async () => {
  const db = new ContactDb();
  const id = db.candidate();
  const result = await enrichCandidateContact(db, id, {
    youtubeDescription: async () => "Dental education channel",
    channelDocument: async () => emptyChannel,
    googleSearch: async () => [],
  });

  assert.equal(result.status, "not_found");
  assert.equal(result.email, null);
  assert.equal(db.row(id).email, null);
  assert.equal(db.row(id).source, "youtube-data-api-v3");
});

test("filters malformed and placeholder emails", async () => {
  assert.equal(normalizeAndValidateEmail("not-an-email"), null);
  assert.equal(normalizeAndValidateEmail("test@example.com"), null);
  assert.equal(normalizeAndValidateEmail("no-reply@realbrand.com"), null);
  assert.deepEqual(
    extractValidEmails([
      "not-an-email test@example.com no-reply@realbrand.com",
    ]),
    [],
  );

  const db = new ContactDb();
  const id = db.candidate();
  const result = await enrichCandidateContact(db, id, {
    youtubeDescription: async () =>
      "Contact test@example.com or no-reply@realbrand.com",
    channelDocument: async () => emptyChannel,
    googleSearch: async () => [],
  });
  assert.equal(result.status, "not_found");
  assert.equal(db.row(id).email, null);
});

test("selects collaboration email when multiple valid emails are present", async () => {
  const text = [
    "Technical support: support@realbrand.com",
    "Business collaborations: partnerships@realbrand.com",
    "General: hello@realbrand.com",
  ].join("\n");
  assert.equal(
    selectBestEmail(extractValidEmails([text]), text),
    "partnerships@realbrand.com",
  );

  const db = new ContactDb();
  const id = db.candidate();
  const result = await enrichCandidateContact(db, id, {
    youtubeDescription: async () => text,
  });
  assert.equal(result.email, "partnerships@realbrand.com");
});

test("uses channel website after description and links contain no email", async () => {
  const db = new ContactDb();
  const id = db.candidate();
  const channel = parseWebsiteDocument(
    '<a href="https://mayadental.com">Official website</a>',
    "https://www.youtube.com/channel/channel-1",
  );
  const website = parseWebsiteDocument(
    '<meta name="description" content="Business: collab@mayadental.com">',
    "https://mayadental.com",
  );
  const calls = [];
  const result = await enrichCandidateContact(db, id, {
    youtubeDescription: async () => {
      calls.push("description");
      return "No email here";
    },
    channelDocument: async () => {
      calls.push("links");
      return channel;
    },
    fetchWebsite: async () => {
      calls.push("website");
      return website;
    },
    googleSearch: async () => {
      calls.push("google");
      return [];
    },
  });

  assert.equal(result.email, "collab@mayadental.com");
  assert.equal(result.foundAt, "website");
  assert.deepEqual(calls, ["description", "links", "website"]);
});

test("Google Search failure is non-destructive and leaves email null", async () => {
  const db = new ContactDb();
  const id = db.candidate();
  const result = await enrichCandidateContact(db, id, {
    youtubeDescription: async () => null,
    channelDocument: async () => emptyChannel,
    googleSearch: async () => {
      throw new Error("mock Google outage");
    },
  });

  assert.equal(result.status, "not_found");
  assert.equal(result.email, null);
  assert.equal(db.row(id).email, null);
  assert.equal(db.row(id).source, "youtube-data-api-v3");
});
