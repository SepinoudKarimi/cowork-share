import type {
  AppNotification,
  CoworkingSpace,
  Membership,
  Message,
  NotificationParams,
  NotificationPrefs,
  Participant,
  Profile,
  PurchaseRecord,
  SharingRequest,
} from "@/types";

export interface DemoDb {
  version: number;
  profiles: Profile[];
  spaces: CoworkingSpace[];
  memberships: Membership[];
  requests: SharingRequest[];
  participants: Participant[];
  messages: Message[];
  notifications: AppNotification[];
  purchases: PurchaseRecord[];
  prefs: Record<string, NotificationPrefs>;
}

export const DB_VERSION = 2;
export const DEFAULT_USER_ID = "u-jordan";

export const DEFAULT_PREFS: NotificationPrefs = {
  new_requests: true,
  joins: true,
  matched: true,
  purchases: true,
  cancellations: true,
  deadlines: true,
  messages: true,
  browser_push: false,
};

export function buildSeed(nowMs = Date.now()): DemoDb {
  const at = (mins: number) => new Date(nowMs + mins * 60000).toISOString();
  const h = (hrs: number) => at(hrs * 60);
  // "Today, 5 PM" — or two hours from now if it's already late in the day.
  const today5 = new Date(nowMs);
  today5.setHours(17, 0, 0, 0);
  const breadDeadline = today5.getTime() - nowMs > 90 * 60000 ? today5.toISOString() : h(2.5);
  const tomorrowAt = (hour: number) => {
    const d = new Date(nowMs);
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  const space: CoworkingSpace = { id: "s-juniper", name: "Juniper Works", city: "Riverside Loft, 3rd floor" };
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
  ];
  const profiles: Profile[] = people.map(([id, full_name, title, avatar_color], i) => ({
    id,
    full_name,
    title,
    avatar_color,
    bio: "",
    created_at: h(-24 * (90 - i * 5)),
  }));
  profiles[0]!.bio = "Always up for splitting snacks. Desk 14 by the window.";

  const memberships: Membership[] = profiles.map((p, i) => ({
    user_id: p.id,
    space_id: space.id,
    role: i === 5 ? "admin" : "member",
    joined_at: p.created_at,
  }));

  // A second, unrelated coworking space: its members and requests must stay invisible to Juniper Works.
  const otherSpace: CoworkingSpace = { id: "s-north", name: "Northside Hub", city: "Harbor Street 12" };
  profiles.push({ id: "u-omar", full_name: "Omar Haddad", title: "Architect", avatar_color: "#0891b2", bio: "", created_at: h(-24 * 30) });
  memberships.push({ user_id: "u-omar", space_id: otherSpace.id, role: "member", joined_at: h(-24 * 30) });

  const requests: SharingRequest[] = [];
  const participants: Participant[] = [];
  const purchases: PurchaseRecord[] = [];

  const req = (
    r: Partial<SharingRequest> & Pick<SharingRequest, "id" | "creator_id" | "item_name" | "category" | "total_price_cents" | "deadline">,
    shares: [string, number, boolean?][],
    createdMinsAgo: number,
  ) => {
    const created = at(-createdMinsAgo);
    requests.push({
      space_id: space.id,
      description: "",
      image_url: null,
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
  ];

  req(
    {
      id: "r-north-coffee",
      space_id: otherSpace.id,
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

  const n = (
    id: string,
    type: AppNotification["type"],
    request_id: string,
    actor_id: string | null,
    title: string,
    body: string,
    params: NotificationParams,
    minsAgo: number,
    read = false,
  ): AppNotification => ({ id, user_id: DEFAULT_USER_ID, request_id, actor_id, type, title, body, params, read, created_at: at(-minsAgo) });

  const notifications: AppNotification[] = [
    n(
      "n1",
      "new_request",
      "r-bread",
      "u-alex",
      "New sharing request",
      "Alex wants to buy Sourdough loaf and is looking for someone to share the remaining 50%. Join and pay only $3.00!",
      { actor: "Alex", item: "Sourdough loaf", units: 50, mode: "percent", unit: "%", cost: 300 },
      35,
    ),
    n(
      "n2",
      "new_request",
      "r-sticky",
      "u-leo",
      "New sharing request",
      "Leo wants to buy Sticky notes mega pack and is looking for someone to share the remaining 16 pads. Join and pay only $12.00!",
      { actor: "Leo", item: "Sticky notes mega pack", units: 16, mode: "quantity", unit: "pads", cost: 1200 },
      90,
    ),
    n(
      "n3",
      "joined",
      "r-bananas",
      "u-mia",
      "Mia joined Bananas (bunch of 6)",
      "Mia claimed 2 bananas for $0.80. 2 bananas left.",
      { actor: "Mia", item: "Bananas (bunch of 6)", units: 2, mode: "quantity", unit: "bananas", cost: 80, remaining: 2, changed: false },
      105,
    ),
    n(
      "n4",
      "fully_matched",
      "r-coffee",
      null,
      "Fully matched! 🎉",
      "Ethiopian coffee beans, 1kg is 100% claimed. Decide who buys it in the chat.",
      { item: "Ethiopian coffee beans, 1kg" },
      55,
      true,
    ),
    n(
      "n5",
      "purchasing",
      "r-soap",
      "u-jonas",
      "Purchase in progress",
      "Jonas is buying Eco dish soap refill, 5L. Check the chat for pickup details.",
      { actor: "Jonas", item: "Eco dish soap refill, 5L" },
      95,
      true,
    ),
    n(
      "n6",
      "purchase_confirmed",
      "r-pastries",
      "u-jordan",
      "Purchase confirmed",
      "Bakery pastry box was bought for $14.80. Your share: $7.40.",
      { item: "Bakery pastry box", total: 1480, share: 740, buyer: "Jordan" },
      60 * 27,
      true,
    ),
  ];

  const prefs: Record<string, NotificationPrefs> = {};
  for (const p of profiles) prefs[p.id] = { ...DEFAULT_PREFS };

  return {
    version: DB_VERSION,
    profiles,
    spaces: [space, otherSpace],
    memberships,
    requests,
    participants,
    messages,
    notifications,
    purchases,
    prefs,
  };
}
