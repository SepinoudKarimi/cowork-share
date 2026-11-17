/**
 * Deterministic demo data (times are relative to "now" so deadlines stay meaningful).
 * Six Spaces cover the interesting cases: different types and currencies, private vs discoverable,
 * open vs approval joining, and a Space the main demo user (Jordan) is NOT a member of.
 */
import { DEFAULT_PREFS } from "@/lib/notification-policy";
import { SPACE_TYPES } from "@/lib/spaces";
import type {
  AppNotification,
  FavoriteItem,
  JoinRequest,
  Membership,
  Message,
  NotificationParams,
  NotificationPrefs,
  Participant,
  Profile,
  PurchaseRecord,
  SharingRequest,
  Space,
  SpaceInvite,
  SpaceNotificationLevel,
  SpaceRole,
  SpaceType,
} from "@/types";

export interface DemoDb {
  version: number;
  profiles: Profile[];
  spaces: Space[];
  memberships: Membership[];
  invites: SpaceInvite[];
  join_requests: JoinRequest[];
  /** Failed invite lookups per user (brute-force protection). */
  invite_attempts: { user_id: string; at: number }[];
  requests: SharingRequest[];
  participants: Participant[];
  messages: Message[];
  notifications: (AppNotification & { dedupe_key?: string | null })[];
  purchases: PurchaseRecord[];
  prefs: Record<string, NotificationPrefs>;
  space_prefs: { user_id: string; space_id: string; level: SpaceNotificationLevel }[];
  favorites: FavoriteItem[];
  /** Discovery notifications held for users on the daily digest. */
  digest_queue: { user_id: string; space_id: string; request_id: string; created_at: string }[];
  last_digest: Record<string, string>;
}

export const DB_VERSION = 3;
export const DEFAULT_USER_ID = "u-jordan";

/** Deterministic invite codes used by the tests and the README walkthrough. */
export const DEMO_INVITES = {
  juniper: "JUNIPER-K7M3-Q9TX",
  berlin: "BERLIN-H4KQ-7XMP",
  berlinExpired: "BERLIN-EXPD-2345",
  berlinRevoked: "BERLIN-RVKD-2345",
  north: "NORTH-W8ZC-5RTB",
  riverside: "RIVERSID-3NHU-6CYA",
  hikers: "WEEKEND-9PJF-2KSV",
} as const;

export function buildSeed(nowMs = Date.now()): DemoDb {
  const at = (mins: number) => new Date(nowMs + mins * 60000).toISOString();
  const h = (hrs: number) => at(hrs * 60);
  // "Today, 5 PM" — or two and a half hours from now if it's already late in the day.
  const today5 = new Date(nowMs);
  today5.setHours(17, 0, 0, 0);
  const breadDeadline = today5.getTime() - nowMs > 90 * 60000 ? today5.toISOString() : h(2.5);
  const tomorrowAt = (hour: number) => {
    const d = new Date(nowMs);
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  /* ── People ── */
  const people: [string, string, string, string][] = [
    ["u-jordan", "Jordan Lee", "Product designer", "#10b981"],
    ["u-alex", "Alex Rivera", "Frontend engineer", "#f97316"],
    ["u-priya", "Priya Shah", "Growth marketer", "#8b5cf6"],
    ["u-sam", "Sam Okafor", "Data analyst", "#0ea5e9"],
    ["u-mia", "Mia Chen", "Illustrator", "#ec4899"],
    ["u-leo", "Leo Novak", "Founder @ Tiny Ledger", "#eab308"],
    ["u-hana", "Hana Kim", "UX researcher", "#14b8a6"],
    ["u-jonas", "Jonas Weber", "Backend engineer", "#6366f1"],
    ["u-zoe", "Zoe Martin", "Copywriter", "#ef4444"],
    ["u-omar", "Omar Haddad", "Architect", "#0891b2"],
    // A brand-new user without any Space — shows the onboarding flow.
    ["u-lena", "Lena Fischer", "Student", "#d946ef"],
  ];
  const profiles: Profile[] = people.map(([id, full_name, title, avatar_color], i) => ({
    id,
    full_name,
    title,
    avatar_color,
    bio: "",
    locale: null,
    created_at: h(-24 * (120 - i * 5)),
  }));
  profiles[0]!.bio = "Always up for splitting snacks. Desk 14 by the window.";

  /* ── Spaces ── */
  const spaces: Space[] = [];
  const memberships: Membership[] = [];
  const space = (
    id: string,
    s: Partial<Space> & Pick<Space, "name" | "type" | "currency" | "created_by">,
    members: [string, SpaceRole][],
    daysAgo: number,
  ) => {
    const created = h(-24 * daysAgo);
    spaces.push({
      id,
      description: "",
      emoji: SPACE_TYPES[s.type as SpaceType].emoji,
      color: SPACE_TYPES[s.type as SpaceType].color,
      cover_url: null,
      language: "en",
      location: null,
      visibility: "private",
      join_policy: "open",
      archived_at: null,
      created_at: created,
      ...s,
    });
    for (const [i, [user_id, role]] of members.entries()) {
      memberships.push({ space_id: id, user_id, role, joined_at: h(-24 * daysAgo + i * 5) });
    }
  };

  space(
    "s-juniper",
    {
      name: "Juniper Works",
      type: "coworking",
      currency: "USD",
      created_by: "u-leo",
      description: "Coworking on the 3rd floor of the Riverside Loft. Split snacks, coffee and office supplies.",
      location: "Riverside Loft, 3rd floor",
    },
    [
      ["u-leo", "owner"],
      ["u-priya", "admin"],
      ["u-jordan", "member"],
      ["u-alex", "member"],
      ["u-sam", "member"],
      ["u-mia", "member"],
      ["u-hana", "member"],
      ["u-jonas", "member"],
      ["u-zoe", "member"],
    ],
    90,
  );
  space(
    "s-berlin",
    {
      name: "Berlin Apartment",
      type: "household",
      currency: "EUR",
      created_by: "u-jordan",
      description: "Our flat in Kreuzberg — groceries, cleaning stuff and the occasional pizza.",
      location: "Berlin-Kreuzberg",
      language: "de",
    },
    [
      ["u-jordan", "owner"],
      ["u-alex", "member"],
      ["u-mia", "member"],
    ],
    60,
  );
  space(
    "s-uni",
    {
      name: "University Friends",
      type: "university",
      currency: "EUR",
      created_by: "u-sam",
      description: "Study group snacks and printing.",
    },
    [
      ["u-sam", "owner"],
      ["u-jordan", "admin"],
      ["u-zoe", "member"],
      ["u-hana", "member"],
    ],
    40,
  );
  space(
    "s-north",
    { name: "Northside Hub", type: "coworking", currency: "USD", created_by: "u-omar", location: "Harbor Street 12" },
    [["u-omar", "owner"]],
    30,
  );
  space(
    "s-riverside",
    {
      name: "Riverside Neighbors",
      type: "neighborhood",
      currency: "EUR",
      created_by: "u-hana",
      description: "Bulk buys for the houses along the river. New neighbours welcome — we just say hi first.",
      location: "Riverside, Berlin",
      visibility: "discoverable",
      join_policy: "approval",
    },
    [
      ["u-hana", "owner"],
      ["u-jonas", "member"],
    ],
    20,
  );
  space(
    "s-hikers",
    {
      name: "Weekend Hikers",
      type: "friends",
      currency: "EUR",
      created_by: "u-zoe",
      description: "Trail snacks, gas canisters and shared gear for weekend trips.",
      visibility: "discoverable",
      join_policy: "open",
    },
    [
      ["u-zoe", "owner"],
      ["u-mia", "member"],
    ],
    15,
  );

  /* ── Invites ── */
  const invites: SpaceInvite[] = [];
  const invite = (id: string, space_id: string, code: string, created_by: string, extra: Partial<SpaceInvite> = {}) =>
    invites.push({
      id,
      space_id,
      code,
      created_by,
      created_at: h(-24 * 5),
      expires_at: null,
      max_uses: null,
      uses: 0,
      revoked_at: null,
      ...extra,
    });
  invite("i-juniper", "s-juniper", DEMO_INVITES.juniper, "u-leo", { uses: 6 });
  invite("i-berlin", "s-berlin", DEMO_INVITES.berlin, "u-jordan", { uses: 2, expires_at: h(24 * 30) });
  invite("i-berlin-old", "s-berlin", DEMO_INVITES.berlinExpired, "u-jordan", { expires_at: h(-24) });
  invite("i-berlin-revoked", "s-berlin", DEMO_INVITES.berlinRevoked, "u-jordan", { revoked_at: h(-48) });
  invite("i-north", "s-north", DEMO_INVITES.north, "u-omar");
  invite("i-riverside", "s-riverside", DEMO_INVITES.riverside, "u-hana");
  invite("i-hikers", "s-hikers", DEMO_INVITES.hikers, "u-zoe");

  /* ── Requests ── */
  const requests: SharingRequest[] = [];
  const participants: Participant[] = [];
  const purchases: PurchaseRecord[] = [];
  const currencyOf = (spaceId: string) => spaces.find((s) => s.id === spaceId)!.currency;

  const req = (
    r: Partial<SharingRequest> & Pick<SharingRequest, "id" | "creator_id" | "item_name" | "category" | "total_price_cents" | "deadline">,
    shares: [string, number, boolean?][],
    createdMinsAgo: number,
  ) => {
    const created = at(-createdMinsAgo);
    const space_id = r.space_id ?? "s-juniper";
    requests.push({
      space_id,
      description: "",
      image_url: null,
      currency: currencyOf(space_id),
      share_mode: "percent",
      total_units: 100,
      unit_label: "%",
      store: null,
      notes: null,
      status: "open",
      purchaser_id: null,
      deadline_reminder_sent: false,
      created_at: created,
      updated_at: created,
      ...r,
    });
    for (const [i, [user_id, units, paid]] of shares.entries()) {
      participants.push({
        request_id: r.id,
        user_id,
        units,
        is_creator: user_id === r.creator_id,
        has_paid: paid ?? false,
        joined_at: at(-createdMinsAgo + i * 7),
      });
    }
  };

  // Juniper Works (USD, coworking): the original sample requests, unchanged.
  req(
    {
      id: "r-bread",
      creator_id: "u-alex",
      item_name: "Sourdough loaf",
      description: "Big country sourdough from the bakery downstairs. I only need half for lunches this week.",
      category: "food",
      total_price_cents: 600,
      deadline: breadDeadline,
      store: "Crumb & Co. Bakery (ground floor)",
      notes: "I can slice it in the kitchen — bring a bag or container.",
    },
    [["u-alex", 50]],
    35,
  );
  req(
    {
      id: "r-watermelon",
      creator_id: "u-hana",
      item_name: "Whole watermelon",
      description: "Seedless, about 4kg. Way too much for one person!",
      category: "groceries",
      total_price_cents: 800,
      deadline: at(50),
      store: "FreshMart on Elm St",
    },
    [
      ["u-hana", 25],
      ["u-zoe", 25],
    ],
    180,
  );
  req(
    {
      id: "r-eggs",
      creator_id: "u-priya",
      item_name: "Free-range eggs (dozen)",
      description: "Organic free-range eggs for the shared fridge — I'll label each person's.",
      category: "groceries",
      total_price_cents: 720,
      share_mode: "quantity",
      total_units: 12,
      unit_label: "eggs",
      deadline: tomorrowAt(10),
      store: "Farmers market stall",
    },
    [
      ["u-priya", 6],
      ["u-sam", 3],
    ],
    240,
  );
  req(
    {
      id: "r-oatmilk",
      creator_id: "u-sam",
      item_name: "Barista oat milk, 6-pack",
      description: "The good foaming kind. Bulk pack saves ~30% vs single cartons.",
      category: "beverages",
      total_price_cents: 1440,
      share_mode: "quantity",
      total_units: 6,
      unit_label: "cartons",
      deadline: tomorrowAt(16),
      store: "Wholesale Club",
    },
    [
      ["u-sam", 2],
      ["u-jordan", 2],
    ],
    300,
  );
  req(
    {
      id: "r-coffee",
      creator_id: "u-mia",
      item_name: "Ethiopian coffee beans, 1kg",
      description: "Light roast from Little Kiln Roasters. Whole beans — the grinder is by the sink.",
      category: "beverages",
      total_price_cents: 2400,
      deadline: tomorrowAt(12),
      store: "Little Kiln Roasters",
      status: "fully_matched",
    },
    [
      ["u-mia", 50],
      ["u-jordan", 25],
      ["u-leo", 25],
    ],
    600,
  );
  req(
    {
      id: "r-soap",
      creator_id: "u-jonas",
      item_name: "Eco dish soap refill, 5L",
      description: "Refill for our desk-cluster bottles. Lasts months.",
      category: "household",
      total_price_cents: 1600,
      deadline: h(5),
      store: "Refill Station",
      status: "purchasing",
      purchaser_id: "u-jonas",
    },
    [
      ["u-jonas", 40],
      ["u-priya", 30],
      ["u-jordan", 30],
    ],
    1500,
  );
  req(
    {
      id: "r-sticky",
      creator_id: "u-leo",
      item_name: "Sticky notes mega pack",
      description: "24 pads, assorted pastels. Perfect for workshops.",
      category: "office",
      total_price_cents: 1800,
      share_mode: "quantity",
      total_units: 24,
      unit_label: "pads",
      deadline: h(72),
      store: "OfficeHub online",
    },
    [["u-leo", 8]],
    90,
  );
  req(
    {
      id: "r-bananas",
      creator_id: "u-jordan",
      item_name: "Bananas (bunch of 6)",
      description: "Afternoon snack supply.",
      category: "groceries",
      total_price_cents: 240,
      share_mode: "quantity",
      total_units: 6,
      unit_label: "bananas",
      deadline: tomorrowAt(9),
      store: "FreshMart on Elm St",
    },
    [
      ["u-jordan", 2],
      ["u-mia", 2],
    ],
    120,
  );
  req(
    {
      id: "r-batteries",
      creator_id: "u-zoe",
      item_name: "AA batteries, 24-pack",
      description: "For keyboards, mice and the meeting room clicker.",
      category: "office",
      total_price_cents: 1999,
      share_mode: "quantity",
      total_units: 24,
      unit_label: "batteries",
      deadline: h(30),
    },
    [
      ["u-zoe", 8],
      ["u-hana", 4],
    ],
    400,
  );
  req(
    {
      id: "r-pastries",
      creator_id: "u-jordan",
      item_name: "Bakery pastry box",
      description: "Friday treat: 8 assorted pastries.",
      category: "snacks",
      total_price_cents: 1600,
      deadline: h(-26),
      status: "completed",
      purchaser_id: "u-jordan",
      store: "Crumb & Co. Bakery",
    },
    [
      ["u-jordan", 50, true],
      ["u-alex", 25, true],
      ["u-mia", 25, true],
    ],
    60 * 30,
  );
  purchases.push({
    id: "p-pastries",
    request_id: "r-pastries",
    purchaser_id: "u-jordan",
    actual_total_cents: 1480,
    purchased_at: h(-27),
    note: "Got the last box — $1.20 off!",
  });
  req(
    {
      id: "r-kombucha",
      creator_id: "u-zoe",
      item_name: "Kombucha crate (12 bottles)",
      description: "Ginger + raspberry mix.",
      category: "beverages",
      total_price_cents: 3000,
      share_mode: "quantity",
      total_units: 12,
      unit_label: "bottles",
      deadline: h(-24 * 6),
      status: "completed",
      purchaser_id: "u-zoe",
    },
    [
      ["u-zoe", 6, true],
      ["u-jordan", 4, true],
      ["u-sam", 2, true],
    ],
    60 * 24 * 7,
  );
  purchases.push({
    id: "p-kombucha",
    request_id: "r-kombucha",
    purchaser_id: "u-zoe",
    actual_total_cents: 3000,
    purchased_at: h(-24 * 6),
    note: null,
  });
  req(
    {
      id: "r-paper",
      creator_id: "u-jordan",
      item_name: "Printer paper, 5 reams",
      description: "A4, 80gsm.",
      category: "office",
      total_price_cents: 2500,
      deadline: h(-48),
      status: "cancelled",
    },
    [["u-jordan", 40]],
    60 * 24 * 4,
  );
  req(
    {
      id: "r-avocado",
      creator_id: "u-sam",
      item_name: "Avocados, bag of 6",
      description: "Ripe Hass avocados.",
      category: "groceries",
      total_price_cents: 650,
      share_mode: "quantity",
      total_units: 6,
      unit_label: "avocados",
      deadline: h(-20),
      status: "expired",
    },
    [["u-sam", 2]],
    60 * 40,
  );

  req(
    {
      id: "r-north-coffee",
      space_id: "s-north",
      creator_id: "u-omar",
      item_name: "Espresso beans, 500g",
      description: "Northside Hub only.",
      category: "beverages",
      total_price_cents: 1400,
      deadline: h(20),
    },
    [["u-omar", 50]],
    60,
  );

  // Berlin Apartment (EUR, household): weight, volume and percent splits.
  req(
    {
      id: "r-apt-rice",
      space_id: "s-berlin",
      creator_id: "u-mia",
      item_name: "Basmati rice, 5 kg",
      description: "Big bag from the Asia market — much cheaper per kilo.",
      category: "groceries",
      total_price_cents: 1250,
      share_mode: "weight",
      total_units: 5000,
      unit_label: "g",
      deadline: h(28),
      store: "Asia Markt Kottbusser Tor",
    },
    [["u-mia", 2000]],
    80,
  );
  req(
    {
      id: "r-apt-detergent",
      space_id: "s-berlin",
      creator_id: "u-jordan",
      item_name: "Laundry detergent, 3 L",
      category: "household",
      total_price_cents: 900,
      share_mode: "volume",
      total_units: 3000,
      unit_label: "ml",
      deadline: h(50),
      store: "dm Drogerie",
    },
    [
      ["u-jordan", 1000],
      ["u-alex", 1000],
    ],
    200,
  );
  req(
    {
      id: "r-apt-bread",
      space_id: "s-berlin",
      creator_id: "u-alex",
      item_name: "Rye bread loaf",
      description: "Fresh from the Bäckerei on the corner.",
      category: "food",
      total_price_cents: 420,
      deadline: h(6),
      store: "Bäckerei Kaiser",
    },
    [["u-alex", 50]],
    25,
  );

  // University Friends (EUR): equal split between four people.
  req(
    {
      id: "r-uni-snacks",
      space_id: "s-uni",
      creator_id: "u-sam",
      item_name: "Exam-week snack box",
      description: "Nuts, fruit bars and dark chocolate for the study sessions.",
      category: "snacks",
      total_price_cents: 1600,
      share_mode: "equal",
      total_units: 4,
      unit_label: "portions",
      deadline: h(40),
    },
    [
      ["u-sam", 1],
      ["u-zoe", 1],
    ],
    300,
  );

  // Riverside Neighbors and Weekend Hikers: visible only to their members.
  req(
    {
      id: "r-river-compost",
      space_id: "s-riverside",
      creator_id: "u-hana",
      item_name: "Organic compost, 40 L",
      category: "household",
      total_price_cents: 1500,
      share_mode: "volume",
      total_units: 40000,
      unit_label: "ml",
      deadline: h(72),
    },
    [["u-hana", 20000]],
    500,
  );
  req(
    {
      id: "r-hike-gas",
      space_id: "s-hikers",
      creator_id: "u-zoe",
      item_name: "Camping gas canisters (4)",
      category: "other",
      total_price_cents: 2000,
      share_mode: "quantity",
      total_units: 4,
      unit_label: "canisters",
      deadline: h(96),
    },
    [["u-zoe", 2]],
    700,
  );

  /* ── Messages ── */
  const messages: Message[] = [
    {
      id: "m1",
      request_id: "r-coffee",
      user_id: "u-mia",
      body: "We're fully matched 🎉 Who wants to grab it? The roastery is two blocks away.",
      created_at: at(-50),
    },
    { id: "m2", request_id: "r-coffee", user_id: "u-leo", body: "I can't today — in calls until 6.", created_at: at(-42) },
    {
      id: "m3",
      request_id: "r-coffee",
      user_id: "u-mia",
      body: "No worries. Jordan, could you? Otherwise I'll go tomorrow morning.",
      created_at: at(-40),
    },
    {
      id: "m4",
      request_id: "r-soap",
      user_id: "u-jonas",
      body: "Heading to the refill station at lunch. I'll leave it on the kitchen shelf with your names.",
      created_at: at(-90),
    },
    {
      id: "m5",
      request_id: "r-soap",
      user_id: "u-priya",
      body: "Amazing, thanks! I'll send you my part once you post the receipt.",
      created_at: at(-85),
    },
    { id: "m6", request_id: "r-pastries", user_id: "u-alex", body: "Paid you, thanks Jordan! 🥐", created_at: h(-25) },
    { id: "m7", request_id: "r-apt-detergent", user_id: "u-alex", body: "I'll pick it up on Saturday 🧺", created_at: at(-150) },
  ];

  /* ── Notifications for Jordan ── */
  const n = (
    id: string,
    type: AppNotification["type"],
    space_id: string,
    request_id: string | null,
    actor_id: string | null,
    title: string,
    body: string,
    params: NotificationParams,
    minsAgo: number,
    read = false,
  ): AppNotification => ({
    id,
    user_id: DEFAULT_USER_ID,
    space_id,
    request_id,
    actor_id,
    type,
    priority: type === "new_request" ? "discovery" : "critical",
    title,
    body,
    params,
    silent: false,
    read,
    created_at: at(-minsAgo),
  });

  const notifications: AppNotification[] = [
    n(
      "n1",
      "new_request",
      "s-juniper",
      "r-bread",
      "u-alex",
      "New sharing request",
      "Alex wants to buy Sourdough loaf and is looking for someone to share the remaining 50%. Join and pay only $3.00!",
      { space: "Juniper Works", actor: "Alex", item: "Sourdough loaf", units: 50, mode: "percent", unit: "%", cost: 300, currency: "USD" },
      35,
    ),
    n(
      "n2",
      "new_request",
      "s-berlin",
      "r-apt-bread",
      "u-alex",
      "New sharing request",
      "Alex wants to buy Rye bread loaf and is looking for someone to share the remaining 50%. Join and pay only €2.10!",
      {
        space: "Berlin Apartment",
        actor: "Alex",
        item: "Rye bread loaf",
        units: 50,
        mode: "percent",
        unit: "%",
        cost: 210,
        currency: "EUR",
      },
      25,
    ),
    n(
      "n3",
      "joined",
      "s-juniper",
      "r-bananas",
      "u-mia",
      "Mia joined Bananas (bunch of 6)",
      "Mia claimed 2 bananas for $0.80. 2 bananas left.",
      {
        space: "Juniper Works",
        actor: "Mia",
        item: "Bananas (bunch of 6)",
        units: 2,
        mode: "quantity",
        unit: "bananas",
        cost: 80,
        currency: "USD",
        remaining: 2,
        changed: false,
      },
      105,
    ),
    n(
      "n4",
      "fully_matched",
      "s-juniper",
      "r-coffee",
      null,
      "Fully matched! 🎉",
      "Ethiopian coffee beans, 1kg is 100% claimed. Decide who buys it in the chat.",
      { space: "Juniper Works", item: "Ethiopian coffee beans, 1kg" },
      55,
      true,
    ),
    n(
      "n5",
      "purchasing",
      "s-juniper",
      "r-soap",
      "u-jonas",
      "Purchase in progress",
      "Jonas is buying Eco dish soap refill, 5L. Check the chat for pickup details.",
      { space: "Juniper Works", actor: "Jonas", item: "Eco dish soap refill, 5L" },
      95,
      true,
    ),
    n(
      "n6",
      "purchase_confirmed",
      "s-juniper",
      "r-pastries",
      "u-jordan",
      "Purchase confirmed",
      "Bakery pastry box was bought for $14.80. Your share: $7.40.",
      { space: "Juniper Works", item: "Bakery pastry box", total: 1480, share: 740, buyer: "Jordan", currency: "USD" },
      60 * 27,
      true,
    ),
  ];

  /* ── Preferences & favourites ── */
  const prefs: Record<string, NotificationPrefs> = {};
  for (const p of profiles) prefs[p.id] = structuredClone(DEFAULT_PREFS);
  const favorites: FavoriteItem[] = [
    {
      id: "f-oatmilk",
      user_id: DEFAULT_USER_ID,
      item_name: "Barista oat milk, 6-pack",
      category: "beverages",
      share_mode: "quantity",
      total_units: 6,
      unit_label: "cartons",
      total_price_cents: 1440,
      store: "Wholesale Club",
      created_at: h(-24 * 10),
    },
    {
      id: "f-coffee",
      user_id: DEFAULT_USER_ID,
      item_name: "Coffee beans, 1kg",
      category: "beverages",
      share_mode: "weight",
      total_units: 1000,
      unit_label: "g",
      total_price_cents: 2400,
      store: null,
      created_at: h(-24 * 9),
    },
  ];

  return {
    version: DB_VERSION,
    profiles,
    spaces,
    memberships,
    invites,
    join_requests: [],
    invite_attempts: [],
    requests,
    participants,
    messages,
    notifications,
    purchases,
    prefs,
    space_prefs: [],
    favorites,
    digest_queue: [],
    last_digest: {},
  };
}
