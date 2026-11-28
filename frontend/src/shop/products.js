import { parseEther } from "viem";

// Three demo suppliers. Their payout addresses are placeholder test addresses: vouchers pay
// whichever address is named, so swap these for wallets you control to watch funds arrive.
export const SUPPLIERS = {
  northline: {
    id: "northline",
    name: "Northline",
    blurb: "Outerwear",
    address: "0x3333333333333333333333333333333333333333",
  },
  stride: {
    id: "stride",
    name: "Stride Co.",
    blurb: "Footwear",
    address: "0x1111111111111111111111111111111111111111",
  },
  brewline: {
    id: "brewline",
    name: "Brewline",
    blurb: "Coffee gear",
    address: "0x2222222222222222222222222222222222222222",
  },
};

// Photos are Unsplash images stored in public/products/ (free to use under the Unsplash license).
// `price` is what you pay, in test AVAX. `discount` (percent) only drives the struck-through
// "was" price and the badge; it never changes what a voucher signs.
const RAW = [
  { id: "denim", name: "Denim Trucker Jacket", supplier: "northline", price: "0.0085", discount: 20, image: "jacket-denim" },
  { id: "hoodie", name: "Full-Zip Hoodie", supplier: "northline", price: "0.0145", image: "jacket-hoodie" },
  { id: "leather", name: "Leather Biker Jacket", supplier: "northline", price: "0.0230", image: "jacket-leather" },
  { id: "windbreaker", name: "Sunny Windbreaker", supplier: "northline", price: "0.0095", discount: 35, image: "jacket-yellow" },

  { id: "plimsoll", name: "Plimsoll Low", supplier: "stride", price: "0.0030", image: "shoe-plimsoll" },
  { id: "court", name: "Court Runner", supplier: "stride", price: "0.0040", discount: 15, image: "shoe-runner" },
  { id: "high", name: "High-Top Classic", supplier: "stride", price: "0.0055", image: "shoe-high" },
  { id: "glide", name: "Air Glide", supplier: "stride", price: "0.0048", discount: 10, image: "shoe-air" },

  { id: "brewkit", name: "Morning Brew Kit", supplier: "brewline", price: "0.0030", image: "coffee-flat" },
  { id: "portafilter", name: "Portafilter Set", supplier: "brewline", price: "0.0060", discount: 20, image: "coffee-portafilter" },
  { id: "espresso", name: "Espresso Cup Set", supplier: "brewline", price: "0.0025", image: "coffee-espresso" },
  { id: "pourjar", name: "Pour-over Jar Set", supplier: "brewline", price: "0.0020", image: "coffee-pour" },

  // Outerwear
  { id: "camel", name: "Camel Wrap Coat", supplier: "northline", price: "0.0210", image: "coat-camel" },
  { id: "overcoat", name: "Notch-Lapel Overcoat", supplier: "northline", price: "0.0240", discount: 15, image: "coat-notch" },
  { id: "bubble-red", name: "Red Bubble Puffer", supplier: "northline", price: "0.0135", image: "puffer-red" },
  { id: "gloss", name: "Gloss Puffer Jacket", supplier: "northline", price: "0.0165", discount: 25, image: "puffer-gloss" },
  { id: "alpine", name: "Alpine Bubble Jacket", supplier: "northline", price: "0.0180", image: "puffer-alpine" },
  { id: "crimson", name: "Crimson Track Jacket", supplier: "northline", price: "0.0075", discount: 30, image: "track-crimson" },
  { id: "trench", name: "Classic Trench Coat", supplier: "northline", price: "0.0220", image: "trench-classic" },
  { id: "chestnut", name: "Chestnut Wool Coat", supplier: "northline", price: "0.0260", image: "coat-chestnut" },
  { id: "street", name: "Street Leather Jacket", supplier: "northline", price: "0.0250", discount: 10, image: "leather-street" },
  { id: "olive", name: "Olive Field Jacket", supplier: "northline", price: "0.0125", image: "field-olive" },

  // Footwear
  { id: "boot-brown", name: "Brown Lace-Up Boot", supplier: "stride", price: "0.0070", image: "boot-brown" },
  { id: "chelsea", name: "Chelsea Boot", supplier: "stride", price: "0.0085", discount: 20, image: "boot-chelsea" },
  { id: "boot-black", name: "Trail Black Boot", supplier: "stride", price: "0.0078", image: "boot-black" },
  { id: "work", name: "Work Boot", supplier: "stride", price: "0.0072", image: "boot-work" },
  { id: "derby", name: "Leather Derby", supplier: "stride", price: "0.0065", image: "shoe-derby" },
  { id: "loafer-black", name: "Black Loafer", supplier: "stride", price: "0.0058", discount: 15, image: "loafer-black" },
  { id: "loafer-brown", name: "Brown Loafer", supplier: "stride", price: "0.0060", image: "loafer-brown" },
  { id: "suede", name: "Suede Penny Loafer", supplier: "stride", price: "0.0062", image: "loafer-suede" },
  { id: "trainer", name: "Cloud Trainer", supplier: "stride", price: "0.0042", discount: 10, image: "trainer-grey" },

  // Coffee gear
  { id: "press", name: "French Press Classic", supplier: "brewline", price: "0.0028", image: "press-classic" },
  { id: "press-xl", name: "Glass French Press 1L", supplier: "brewline", price: "0.0035", discount: 20, image: "press-glass" },
  { id: "barista", name: "Barista Portafilter", supplier: "brewline", price: "0.0070", image: "barista-portafilter" },
  { id: "machine", name: "Compact Espresso Machine", supplier: "brewline", price: "0.0180", discount: 15, image: "espresso-machine" },
  { id: "brewer", name: "Pour-over Brewer", supplier: "brewline", price: "0.0032", image: "brewer-pour" },
  { id: "cup", name: "Porcelain Coffee Cup", supplier: "brewline", price: "0.0015", image: "cup-porcelain" },
  { id: "mugs", name: "Green Mug Pair", supplier: "brewline", price: "0.0022", image: "mug-green" },
  { id: "saucer", name: "Cup & Saucer", supplier: "brewline", price: "0.0018", discount: 10, image: "cup-saucer" },
  { id: "roast", name: "Roasted Beans, 500 g", supplier: "brewline", price: "0.0026", image: "beans-roasted" },
];

const withPrices = RAW.map((p) => {
  const wei = parseEther(p.price);
  return {
    ...p,
    wei,
    wasWei: p.discount ? (wei * 100n) / BigInt(100 - p.discount) : null,
    image: `/products/${p.image}.jpg`,
  };
});

// Interleave suppliers so the "All" view mixes outerwear, footwear and coffee gear.
const bySupplier = Object.keys(SUPPLIERS).map((id) => withPrices.filter((p) => p.supplier === id));
export const PRODUCTS = Array.from({ length: Math.max(...bySupplier.map((l) => l.length)) }, (_, i) =>
  bySupplier.map((l) => l[i]).filter(Boolean),
).flat();

export const productById = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
export const supplierByAddress = Object.fromEntries(
  Object.values(SUPPLIERS).map((s) => [s.address.toLowerCase(), s]),
);
