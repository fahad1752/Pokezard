/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  description: string;
  image: string;
  inStock: boolean;
  stock: number;
  isOutOfStock?: boolean;
}

export const PRODUCTS: Product[] = [
  {
    id: "1",
    name: "Charizard VMAX - Shiny Vault",
    price: 150,
    category: "Single Cards",
    description: "Mint condition Shiny Charizard VMAX from the Shining Fates expansion.",
    image: "https://images.unsplash.com/photo-1627339669508-3939042f6047?auto=format&fit=crop&q=80&w=800",
    inStock: true,
    stock: 5
  },
  {
    id: "2",
    name: "Pokemon TCG: Silver Tempest Booster Box",
    price: 110,
    category: "Packs & Boxes",
    description: "Contains 36 booster packs. Each pack contains 10 cards and a Basic Energy.",
    image: "https://images.unsplash.com/photo-1610819013583-6997aae29718?auto=format&fit=crop&q=80&w=800",
    inStock: true,
    stock: 12
  },
  {
    id: "3",
    name: "Dragon Shield Matte Sleeves - Crimson",
    price: 12,
    category: "Accessories",
    description: "100 count non-glare gaming sleeves for standard size TCG cards.",
    image: "https://images.unsplash.com/photo-1612036782180-6f0b6cd846fe?auto=format&fit=crop&q=80&w=800",
    inStock: false,
    stock: 0
  },
  {
    id: "4",
    name: "MTG: Modern Horizons 3 Play Booster",
    price: 8,
    category: "Packs & Boxes",
    description: "The best way to see what's new in Modern. Play with powerful cards and classic mechanics.",
    image: "https://images.unsplash.com/photo-1601987177651-8edfe6c20009?auto=format&fit=crop&q=80&w=800",
    inStock: true,
    stock: 24
  },
  {
    id: "5",
    name: "Deck Box - Leather Finish (Purple)",
    price: 25,
    category: "Accessories",
    description: "Premium magnetic closing deck box. Holds up to 100 double-sleeved cards.",
    image: "https://images.unsplash.com/photo-1544652478-6653e09f18a2?auto=format&fit=crop&q=80&w=800",
    inStock: true,
    stock: 8
  },
  {
    id: "6",
    name: "One Piece TCG: Romance Dawn Booster Box",
    price: 180,
    category: "Packs & Boxes",
    description: "The first booster expansion for the One Piece Card Game. Features popular characters like Luffy, Zoro, and more.",
    image: "https://images.unsplash.com/photo-1612036782180-6f0b6cd846fe?auto=format&fit=crop&q=80&w=800",
    inStock: true,
    stock: 3
  },
  {
    id: "7",
    name: "Blue-Eyes White Dragon (Ghost Rare)",
    price: 850,
    category: "Single Cards",
    description: "Extremely rare Ghost Rare version of the legendary Blue-Eyes White Dragon.",
    image: "https://images.unsplash.com/photo-1635323544321-f09c2a74c31e?auto=format&fit=crop&q=80&w=800",
    inStock: true,
    stock: 1
  },
];
