/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { 
  ShoppingBag, 
  Search, 
  X, 
  Plus, 
  Minus, 
  ZoomIn,
  ChevronRight, 
  ArrowRight,
  Menu,
  Home,
  CheckCircle2,
  Flame,
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  Check,
  History as HistoryIcon,
  Settings,
  Trash2,
  Edit2,
  ChevronLeft,
  LogOut,
  ShieldCheck,
  Database,
  Grid,
  Upload,
  User,
  Package,
  Truck,
  MapPin,
  Phone,
  Copy,
  Image as ImageIcon
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { supabase } from "./lib/supabase";
import { Product, PRODUCTS as DEFAULT_PRODUCTS } from "./data/products";
import { DISTRICTS } from "./data/districts";
import { compressImage } from "./lib/imageCompressor";
import { cacheGet, cacheSet } from "./lib/cache";
import { uploadImageDataUrl, PRODUCT_IMAGES_BUCKET } from "./lib/storage";

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface SupabaseErrorInfo {
  error: string;
  operationType: OperationType;
  table: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  }
}

function handleSupabaseError(error: any, operationType: OperationType, table: string | null, userId?: string | null, email?: string | null, addToast?: any) {
  const errInfo: SupabaseErrorInfo = {
    error: error?.message || String(error),
    authInfo: {
      userId,
      email,
    },
    operationType,
    table
  };
  
  const isNetworkIssue = errInfo.error.includes("Failed to fetch") || errInfo.error.includes("timeout") || errInfo.error.includes("Unterminated string");
  
  if (isNetworkIssue) {
    console.warn(`[Supabase Network/Timeout] ${operationType} on ${table || 'unknown'}:`, errInfo.error);
    if (addToast) {
      addToast("Network issue or timeout communicating with database.", "warning");
    }
    return;
  }
  
  console.error(`[Supabase Error] ${operationType} on ${table || 'unknown'}:\n${errInfo.error}`);
}

interface CartItem extends Product {
  quantity: number;
}

const Price = ({ amount, className = "" }: { amount: number | string, className?: string }) => (
  <span className={`inline-flex items-center tabular-nums ${className}`}>
    <span className="text-[0.9em] font-medium mr-0.5 opacity-50 select-none">৳</span>
    <span className="font-black tracking-tight">{amount}</span>
  </span>
);

function readStorageArray(key: string): any[] {
  try {
    const saved = localStorage.getItem(key);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const productsRef = useRef<Product[]>([]);
  const fetchSeqRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [migrationStatus, setMigrationStatus] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() => readStorageArray("shop_cart"));

  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedMainCategory, setSelectedMainCategory] = useState<string | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [toasts, setToasts] = useState<{ id: string; message: string; type: 'success' | 'error' | 'info' }[]>([]);

  const addToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };
  const [currentView, setCurrentView] = useState<'home' | 'profile'>('home');
  const [trackingIdInput, setTrackingIdInput] = useState("");
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [managedCategories, setManagedCategories] = useState<any[]>([]);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", img: "", parentId: "" });
  const [featuredCategories, setFeaturedCategories] = useState<any[]>([]);
  const [editingFeaturedCategory, setEditingFeaturedCategory] = useState<any>(null);
  const [featuredCategoryForm, setFeaturedCategoryForm] = useState({ name: "", img: "", count: "" });

  // Scroll to top visibility (passive + threshold check to avoid re-renders on every pixel)
  useEffect(() => {
    const handleScroll = () => {
      const next = window.scrollY > 500;
      setShowScrollTop(prev => (prev === next ? prev : next));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [trackingResult, setTrackingResult] = useState<any>(null);
  const [isOrderPlaced, setIsOrderPlaced] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [orders, setOrders] = useState<any[]>(() => readStorageArray("shop_orders"));
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [buyQuantity, setBuyQuantity] = useState(1);

  useEffect(() => {
    if (selectedProduct) {
      setBuyQuantity(1);
    }
  }, [selectedProduct]);
  const [selectedDistrict, setSelectedDistrict] = useState('Dhaka');
  const [sortOrder, setSortOrder] = useState<'default' | 'low-to-high' | 'high-to-low'>('default');
  const [showOnlyInStock, setShowOnlyInStock] = useState(false);
  const [isFilterVisible, setIsFilterVisible] = useState(false);
  
  const [authEmail, setAuthEmail] = useState("");
  const [authName, setAuthName] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  
  // Admin State
  const [adminTab, setAdminTab] = useState<'inventory' | 'orders' | 'categories'>('inventory');
  const [adminOrderFilter, setAdminOrderFilter] = useState<string>('All');
  const [adminInventorySearch, setAdminInventorySearch] = useState<string>('');
  const [adminOrdersLoading, setAdminOrdersLoading] = useState<boolean>(false);
  const [user, setUser] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [logoClicks, setLogoClicks] = useState(0);
  const [adminOrders, setAdminOrders] = useState<any[]>([]);
  const [userOrders, setUserOrders] = useState<any[]>([]);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    displayName: "",
    photoURL: "",
    phone: "",
    address: "",
    bio: ""
  });
  
  // Admin Product Form
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState({
    name: "",
    price: 0,
    mainCategory: "",
    category: "",
    description: "",
    image: "",
    inStock: true,
    stock: 0
  });
  
  // Checkout & Payment State
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount: number } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'cod' | 'card'>('bkash');
  const [paymentAmountType, setPaymentAmountType] = useState<'full' | 'delivery'>('full');
  const [copiedBkash, setCopiedBkash] = useState(false);
  const copyTimeoutRef = useRef<number | null>(null);
  const BKASH_NUMBER = "01718283790";

  const handleCopyBkashNumber = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(BKASH_NUMBER);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = BKASH_NUMBER;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, BKASH_NUMBER.length);
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopiedBkash(true);
      addToast(`bKash number ${BKASH_NUMBER} copied!`, "success");
      if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = window.setTimeout(() => setCopiedBkash(false), 2500);
    } catch {
      addToast("Could not copy automatically. Please long-press the number.", "error");
    }
  };

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
    };
  }, []);
  const [checkoutDetails, setCheckoutDetails] = useState({
    fullName: "",
    phone: "",
    address: "",
    transactionId: "",
    senderNumber: ""
  });

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);

    try {
      if (authMode === 'signup') {
        if (!authName.trim()) {
          setAuthError("Please enter your name.");
          setAuthLoading(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: authEmail,
          password: authPassword,
          options: {
            data: {
              full_name: authName
            }
          }
        });
        if (error) throw error;
        addToast("Check your email for confirmation!", "info");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password: authPassword,
        });
        if (error) throw error;
      }
      setIsAuthModalOpen(false);
      setAuthEmail("");
      setAuthName("");
      setAuthPassword("");
    } catch (error: any) {
      console.error("Auth error:", error);
      setAuthError(error.message || "An error occurred during authentication.");
    } finally {
      setAuthLoading(false);
    }
  };

  const signInWithGoogle = async (): Promise<{ ok: boolean; error?: string }> => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin
      }
    });
    if (error) {
      addToast(error.message, "error");
      return { ok: false, error: error.message };
    }
    return { ok: true };
  };

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      addToast(error.message, "error");
    } else {
      addToast("Signed out successfully", "success");
      setCurrentView('home');
      setIsAdmin(false);
    }
  };

  // Persistence & Data Fetching — progressive metadata-first + IndexedDB delta sync
  // Cuts initial load from ~26s (5.9MB of inline base64) to ~0.6s (9KB metadata) with instant repeat visits.
  const mapProductMeta = useCallback((p: any, existing?: Product): Product => {
    const existingImg = existing && (existing as any).updated_at === p.updated_at ? existing.image : "";
    return {
      ...p,
      description: p.description || p.details || p.desc || p.product_description || p.product_details || localStorage.getItem('desc_' + p.id) || DEFAULT_PRODUCTS.find((d: any) => d.id === p.id)?.description || existing?.description || "",
      image: p.image || p.image_url || p.img || p.photo_url || p.photo || existingImg || "",
      inStock: p.in_stock !== undefined ? p.in_stock : (p.inStock !== undefined ? p.inStock : (p.stock !== undefined ? p.stock > 0 : true)),
      mainCategory: p.maincategory !== undefined ? p.maincategory : (p.main_category !== undefined ? p.main_category : (p.mainCategory !== undefined ? p.mainCategory : ""))
    };
  }, []);

  const fetchProducts = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setProductsError(null);
    try {
      // 1. Hydrate fast from current state or IndexedDB on first load
      let knownList = productsRef.current;
      if (knownList.length === 0) {
        const cached = await cacheGet<Product[]>('products_v1');
        if (seq === fetchSeqRef.current && cached && cached.length > 0) {
          knownList = cached;
          productsRef.current = cached;
          setProducts(cached);
          setLoading(false);
        }
      }

      // 2. Fetch lightweight metadata only (~9KB instead of 5.9MB)
      const { data: metaRows, error } = await supabase
        .from('products')
        .select('id,name,price,category,maincategory,stock,inStock,created_at,updated_at')
        .order('created_at', { ascending: false });

      if (seq !== fetchSeqRef.current) return;

      if (error) {
        if (knownList.length === 0) {
          setProductsError(error.message || 'Unable to load products right now.');
        }
        try {
          handleSupabaseError(error, OperationType.GET, "products");
        } catch (e) {}
        return;
      }

      const existingMap = new Map<string, Product>();
      for (const item of knownList) existingMap.set(item.id, item);

      const merged = (metaRows || []).map((row: any) =>
        mapProductMeta(row, existingMap.get(row.id))
      );

      productsRef.current = merged;
      setProducts(merged);
      setLoading(false);

      // 3. Stream missing/changed images in small batches (first 8 visible immediately)
      const missingIds = merged
        .filter((p) => !p.image)
        .map((p) => p.id);

      if (missingIds.length === 0) {
        cacheSet('products_v1', merged);
        return;
      }

      const batchSize = 8;
      const batches: string[][] = [];
      for (let i = 0; i < missingIds.length; i += batchSize) {
        batches.push(missingIds.slice(i, i + batchSize));
      }

      const applyImageBatch = async (ids: string[]) => {
        const { data: imgRows, error: imgErr } = await supabase
          .from('products')
          .select('id,img')
          .in('id', ids);

        if (seq !== fetchSeqRef.current || imgErr || !imgRows) return;

        const imgMap = new Map<string, string>();
        for (const r of imgRows as any[]) {
          if (r.img) imgMap.set(r.id, r.img);
        }
        if (imgMap.size === 0) return;

        setProducts((prev) => {
          const updated = prev.map((p) =>
            imgMap.has(p.id) ? { ...p, image: imgMap.get(p.id)! } : p
          );
          productsRef.current = updated;
          cacheSet('products_v1', updated);
          return updated;
        });
      };

      // First batch immediately for fastest perceived above-the-fold images
      await applyImageBatch(batches[0]);

      // Remaining batches concurrently with gentle parallelism (2 at a time)
      const rest = batches.slice(1);
      for (let i = 0; i < rest.length; i += 2) {
        if (seq !== fetchSeqRef.current) return;
        await Promise.all(rest.slice(i, i + 2).map(applyImageBatch));
      }
    } catch (err: any) {
      if (seq === fetchSeqRef.current && productsRef.current.length === 0) {
        setProductsError(err?.message || 'Connection issue while loading products.');
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [mapProductMeta]);

  useEffect(() => {
    fetchProducts();

    // Real-time subscription (now triggers lightweight 9KB delta sync)
    const channel = supabase
      .channel('products-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        fetchProducts();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchProducts]);

  useEffect(() => {
    let active = true;
    const fetchFeaturedCategories = async () => {
      try {
        const cached = await cacheGet<any[]>('featured_categories_v1');
        if (active && cached && cached.length > 0) {
          setFeaturedCategories(cached);
          setFeaturedLoading(false);
        }

        const { data, error } = await supabase
          .from('featured_categories')
          .select('id,name,img,count,order')
          .order('order', { ascending: true });

        if (!active) return;

        if (error) {
          try {
            handleSupabaseError(error, OperationType.GET, "featured_categories");
          } catch (e) {}
        } else {
          const rows = data || [];
          setFeaturedCategories(rows);
          cacheSet('featured_categories_v1', rows);
        }
      } finally {
        if (active) setFeaturedLoading(false);
      }
    };

    fetchFeaturedCategories();

    const channel = supabase
      .channel('featured-categories-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'featured_categories' }, () => {
        fetchFeaturedCategories();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const fetchCategories = async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('name');

      if (error) {
        try {
          handleSupabaseError(error, OperationType.GET, "categories");
        } catch (e) {}
      } else {
        setManagedCategories(data || []);
      }
    };

    fetchCategories();

    const channel = supabase
      .channel('categories-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => {
        fetchCategories();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (isAdmin) {
      const fetchOrders = async (showLoader = false) => {
        if (showLoader) setAdminOrdersLoading(true);
        try {
          const { data, error } = await supabase
            .from('orders')
            .select('*')
            .order('created_at', { ascending: false });
          
          if (error) {
            try {
              handleSupabaseError(error, OperationType.GET, "orders", user?.id, user?.email);
            } catch (e) {}
          } else {
            const mappedAdminOrders = (data || []).map(o => {
              const items = o.cart || o.items || [];
              const meta = items.find((i: any) => i.isMetadata);
              const actualCart = items.filter((i: any) => !i.isMetadata);
              return {
                ...o,
                items: actualCart,
                date: o.created_at ? new Date(o.created_at).toLocaleDateString() : o.date || 'Unknown',
                customer: o.customer || {
                  fullName: o.customerName || 'Unknown',
                  phone: o.phone || 'N/A',
                  address: o.address || 'N/A',
                  district: o.district || 'N/A',
                  transactionId: o.transactionId || meta?.transactionId || '',
                  senderNumber: o.senderNumber || meta?.senderNumber || '',
                }
              };
            });
            setAdminOrders(mappedAdminOrders);
          }
        } finally {
          setAdminOrdersLoading(false);
        }
      };

      fetchOrders(true);

      const channel = supabase
        .channel('admin-orders-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
          fetchOrders(false);
        })
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [isAdmin]);

  useEffect(() => {
    if (user) {
      const fetchUserOrders = async () => {
        const { data, error } = await supabase
          .from('orders')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });
        
        if (!error) {
          const mappedUserOrders = (data || []).map(o => {
            const items = o.cart || o.items || [];
            const meta = items.find((i: any) => i.isMetadata);
            const actualCart = items.filter((i: any) => !i.isMetadata);
            return {
              ...o,
              items: actualCart,
              date: o.created_at ? new Date(o.created_at).toLocaleDateString() : o.date || 'Unknown',
              customer: o.customer || {
                fullName: o.customerName || 'Unknown',
                phone: o.phone || 'N/A',
                address: o.address || 'N/A',
                district: o.district || 'N/A',
                transactionId: o.transactionId || meta?.transactionId || '',
                senderNumber: o.senderNumber || meta?.senderNumber || '',
              }
            };
          });
          setUserOrders(mappedUserOrders);
        }
      };

      fetchUserOrders();

      const channel = supabase
        .channel(`user-orders-${user.id}`)
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'orders', 
          filter: `user_id=eq.${user.id}` 
        }, () => {
          fetchUserOrders();
        })
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } else {
      setUserOrders([]);
    }
  }, [user]);

  useEffect(() => {
    const checkAdminStatus = async (userId: string, email?: string) => {
      // Hardcoded admin for convenience
      if (email === 'mosiur1752@gmail.com') {
        setIsAdmin(true);
        addToast("Admin access granted via security bypass.", "info");
        return;
      }
      
      const { data, error } = await supabase
        .from('users')
        .select('is_admin')
        .eq('id', userId)
        .single();
      
      if (!error && data) {
        setIsAdmin(data.is_admin === true);
        if (data.is_admin) addToast("Admin session verified.", "info");
      } else {
        // If user document doesn't exist yet, we still check email
        const isHardcodedAdmin = email === 'mosiur1752@gmail.com';
        setIsAdmin(isHardcodedAdmin);
        if (isHardcodedAdmin) addToast("Admin access granted via email verification.", "info");
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      const user = session?.user || null;
      setUser(user);
      if (user) {
        checkAdminStatus(user.id, user.email);
      } else {
        setIsAdmin(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user || null;
      setUser(user);
      if (user) {
        checkAdminStatus(user.id, user.email);
      } else {
        setIsAdmin(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) {
      const fetchProfile = async () => {
        const { data, error } = await supabase
          .from('users')
          .select('*')
          .eq('id', user.id)
          .single();
        
        if (!error && data) {
          setUserProfile(data);
          setProfileForm({
            displayName: data.displayName || user.user_metadata?.full_name || "",
            photoURL: data.photoURL || user.user_metadata?.avatar_url || "",
            phone: data.phone || "",
            address: data.address || "",
            bio: data.bio || ""
          });
        }
      };

      fetchProfile();

      const channel = supabase
        .channel(`user-profile-${user.id}`)
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'users', 
          filter: `id=eq.${user.id}` 
        }, () => {
          fetchProfile();
        })
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } else {
      setUserProfile(null);
    }
  }, [user]);

  const handleSaveProfile = async () => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('users')
        .upsert({
          id: user.id,
          displayName: profileForm.displayName,
          photoURL: profileForm.photoURL,
          phone: profileForm.phone,
          address: profileForm.address,
          bio: profileForm.bio,
          email: user.email,
          updated_at: new Date().toISOString()
        });
      
      if (error) throw error;
      setIsEditingProfile(false);
      addToast("Profile updated successfully!", "success");
    } catch (error) {
      handleSupabaseError(error, OperationType.WRITE, `users/${user.id}`, user.id, user.email);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
          if (file) {
            compressImage(file, 800)
              .then((b64) => setProfileForm(prev => ({ ...prev, photoURL: b64 })))
              .catch(err => console.error("Image compression failed", err));
          }
  };

  // Derived state
  const isProductInStock = (p: Product) => Boolean(p.inStock) && (p.stock ?? 0) > 0;

  const filteredProducts = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const result = products.filter((p) => {
      const matchesSearch = !normalizedQuery ||
        p.name.toLowerCase().includes(normalizedQuery) ||
        (p.category || "").toLowerCase().includes(normalizedQuery) ||
        (p.mainCategory || "").toLowerCase().includes(normalizedQuery);
      
      const matchesMainCategory = !selectedMainCategory ||
        p.mainCategory === selectedMainCategory ||
        p.category === selectedMainCategory;
      const matchesCategory = selectedCategory === "All" || p.category === selectedCategory;
      const matchesStock = !showOnlyInStock || isProductInStock(p);
      
      return matchesSearch && matchesMainCategory && matchesCategory && matchesStock;
    });

    if (sortOrder === 'low-to-high') {
      result.sort((a, b) => a.price - b.price);
    } else if (sortOrder === 'high-to-low') {
      result.sort((a, b) => b.price - a.price);
    } else {
      // Default / Latest — compare ISO timestamps directly when available
      const getTs = (p: any) => {
        const raw = p.created_at || p.createdAt;
        if (!raw) return 0;
        const parsed = typeof raw === 'number' ? raw : Date.parse(raw);
        return Number.isNaN(parsed) ? 0 : parsed;
      };
      const tsMap = new Map<string, number>();
      for (const p of result) tsMap.set(p.id, getTs(p));
      result.sort((a, b) => (tsMap.get(b.id) || 0) - (tsMap.get(a.id) || 0));
    }

    return result;
  }, [products, searchQuery, selectedCategory, selectedMainCategory, sortOrder, showOnlyInStock]);

  const mainCategoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const fc of featuredCategories) {
      const name = (fc?.name || '').trim();
      if (name && name !== 'All' && name !== 'Featured' && !seen.has(name)) {
        seen.add(name);
        list.push(name);
      }
    }
    for (const p of products) {
      const name = (p.mainCategory || '').trim();
      if (name && name !== 'All' && name !== 'Featured' && !seen.has(name)) {
        seen.add(name);
        list.push(name);
      }
    }
    return list;
  }, [featuredCategories, products]);

  const categories = useMemo(() => {
    const mainSet = new Set(mainCategoryOptions);
    const activeFeatured = selectedMainCategory
      ? featuredCategories.find(fc => fc.name === selectedMainCategory)
      : null;

    const managedNames = managedCategories
      .filter(c => !activeFeatured || !c.parentId || c.parentId === activeFeatured.id)
      .map(c => (typeof c === 'string' ? c : c.name)?.trim())
      .filter((name): name is string => Boolean(name && name !== 'All' && !mainSet.has(name)));

    const subSet = new Set<string>(managedNames);

    for (const p of products) {
      if (selectedMainCategory && p.mainCategory !== selectedMainCategory) continue;
      const sub = (p.category || '').trim();
      if (sub && sub !== 'All' && !mainSet.has(sub)) {
        subSet.add(sub);
      }
    }

    return Array.from(subSet).sort((a, b) => a.localeCompare(b));
  }, [managedCategories, featuredCategories, products, selectedMainCategory, mainCategoryOptions]);

  const filteredAdminProducts = useMemo(() => {
    const q = adminInventorySearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      (p.mainCategory || '').toLowerCase().includes(q)
    );
  }, [products, adminInventorySearch]);

  const filteredAdminOrders = useMemo(() => {
    if (adminOrderFilter === 'All') return adminOrders;
    return adminOrders.filter(o => o.status === adminOrderFilter);
  }, [adminOrders, adminOrderFilter]);

  const { cartTotal, cartCount } = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const item of cart) {
      total += item.price * item.quantity;
      count += item.quantity;
    }
    return { cartTotal: total, cartCount: count };
  }, [cart]);

  const featuredGridCols = useMemo(() => {
    if (featuredCategories.length === 4) return "grid-cols-2 lg:grid-cols-4";
    if (featuredCategories.length === 2) return "grid-cols-1 sm:grid-cols-2";
    return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
  }, [featuredCategories.length]);
  
  const deliveryLocation = selectedDistrict === 'Dhaka' ? 'Inside Dhaka' : 'Outside Dhaka';
  const shippingCharge = deliveryLocation === 'Inside Dhaka' ? 100 : 130;
  
  const discountAmount = appliedPromo ? Math.round(cartTotal * (appliedPromo.discount / 100)) : 0;
  const totalAfterDiscount = cartTotal - discountAmount;
  const totalWithShipping = totalAfterDiscount + shippingCharge;
  
  const amountToPayNow = paymentAmountType === 'full' ? totalWithShipping : shippingCharge;

  // Actions
  const handleLogoClick = () => {
    setCurrentView('home');
    setSelectedCategory('All');
    setSelectedMainCategory(null);
    setLogoClicks(prev => prev + 1);
    if (logoClicks >= 4) {
      setIsAdminPanelOpen(true);
      setLogoClicks(0);
    }
  };

  const seedProducts = async () => {
    if (!isAdmin) return;
    try {
      for (const prod of DEFAULT_PRODUCTS) {
        const { error } = await supabase
          .from('products')
          .upsert({ 
            id: prod.id,
            name: prod.name,
            price: prod.price,
            category: prod.category,
            img: prod.image,
            stock: prod.stock,
            updated_at: new Date().toISOString() 
          });
        if (error) throw error;
      }
      addToast("Database seeded successfully!", 'success');
    } catch (error) {
      addToast("Failed to seed database.", 'error');
      handleSupabaseError(error, OperationType.WRITE, "products", user?.id, user?.email);
    }
  };

  const handleAdminAuth = async () => {
    try {
      await signInWithGoogle();
    } catch (error) {
      alert("Login failed");
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      addToast("Error: Admin permissions required to save products.", "error");
      return;
    }
    try {
      let imageToSave = productForm.image;
      if (imageToSave.startsWith('data:')) {
        const uploadedUrl = await uploadImageDataUrl(imageToSave, `products/${editingProduct?.id || 'item'}`);
        if (uploadedUrl) imageToSave = uploadedUrl;
      }

      const supabaseProduct = {
        name: productForm.name,
        price: productForm.price,
        category: productForm.category,
        maincategory: productForm.mainCategory,
        img: imageToSave,
        stock: productForm.stock,
        inStock: productForm.inStock && productForm.stock > 0,
        updated_at: new Date().toISOString()
      };

      if (editingProduct) {
        const { error } = await supabase
          .from('products')
          .update(supabaseProduct)
          .eq('id', editingProduct.id);
        if (error) throw error;
        localStorage.setItem('desc_' + editingProduct.id, productForm.description);
        
        setProducts(prev => prev.map(p => p.id === editingProduct.id ? { 
          ...p, 
          ...supabaseProduct, 
          image: supabaseProduct.img, 
          description: productForm.description 
        } : p));
      } else {
        const newId = `prod-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const { error } = await supabase
          .from('products')
          .insert([{ 
            ...supabaseProduct, 
            id: newId,
            created_at: new Date().toISOString()
          }]);
        if (error) throw error;
        localStorage.setItem('desc_' + newId, productForm.description);
        
        setProducts(prev => [{
          ...supabaseProduct, 
          id: newId, 
          image: supabaseProduct.img, 
          description: productForm.description 
        } as any, ...prev]);
      }
      setIsAddingProduct(false);
      setEditingProduct(null);
      setProductForm({ name: "", price: 0, mainCategory: "Featured", category: "Single Cards", description: "", image: "", inStock: true, stock: 0 });
      addToast(editingProduct ? "Product updated successfully!" : "Product added successfully!", "success");
    } catch (error: any) {
      const errorMsg = error?.message || (typeof error === 'object' ? JSON.stringify(error, Object.getOwnPropertyNames(error), 2) : String(error));
      addToast(`Error saving product: ${errorMsg}`, 'error');
      handleSupabaseError(error, OperationType.WRITE, "products", user?.id, user?.email);
    }
  };

  const handleMigrateImagesToStorage = async () => {
    if (!isAdmin || migrationStatus) return;
    const inlineProducts = products.filter(p => p.image?.startsWith('data:'));
    const inlineCategories = featuredCategories.filter(c => c.img?.startsWith('data:'));
    const total = inlineProducts.length + inlineCategories.length;
    if (total === 0) {
      addToast("All images are already optimized URLs!", "info");
      return;
    }

    let done = 0;
    let migrated = 0;
    for (const p of inlineProducts) {
      setMigrationStatus(`Moving ${++done}/${total}...`);
      const url = await uploadImageDataUrl(p.image, `products/${p.id}`);
      if (!url) {
        setMigrationStatus(null);
        addToast(`Create a public Supabase Storage bucket named "${PRODUCT_IMAGES_BUCKET}" first, then retry.`, "error");
        return;
      }
      const { error } = await supabase
        .from('products')
        .update({ img: url, updated_at: new Date().toISOString() })
        .eq('id', p.id);
      if (!error) migrated++;
    }
    for (const c of inlineCategories) {
      setMigrationStatus(`Moving ${++done}/${total}...`);
      const url = await uploadImageDataUrl(c.img, `categories/${c.id}`);
      if (url) {
        const { error } = await supabase
          .from('featured_categories')
          .update({ img: url, updated_at: new Date().toISOString() })
          .eq('id', c.id);
        if (!error) migrated++;
      }
    }

    setMigrationStatus(null);
    addToast(`Moved ${migrated}/${total} images to fast Storage URLs!`, "success");
    fetchProducts();
  };

  const handleDeleteProduct = async (id: string | number, name?: string) => {
    if (!isAdmin) return;
    const confirmed = window.confirm(`Delete "${name || 'this product'}"? This cannot be undone.`);
    if (!confirmed) return;
    try {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', String(id));
      if (error) throw error;
      setProducts(prev => {
        const next = prev.filter(p => p.id !== String(id));
        productsRef.current = next;
        cacheSet('products_v1', next);
        return next;
      });
      addToast("Product deleted successfully.", "success");
    } catch (error: any) {
      addToast(`Delete failed: ${error?.message || (typeof error === 'object' ? JSON.stringify(error) : String(error))}`, 'error');
      handleSupabaseError(error, OperationType.DELETE, `products/${id}`, user?.id, user?.email);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      addToast("Access Denied: Admin required.", "error");
      return;
    }
    const trimmedName = categoryForm.name.trim();
    if (!trimmedName) {
      addToast("Category name cannot be empty.", "error");
      return;
    }

    try {
      const { data: existing, error: fetchError } = await supabase
        .from('categories')
        .select('id')
        .eq('name', trimmedName);
      
      if (fetchError) throw fetchError;
      if (existing && existing.length > 0) {
        addToast("Category already exists.", "error");
        return;
      }

      const { error } = await supabase
        .from('categories')
        .insert([{ 
          name: trimmedName, 
          img: categoryForm.img,
          parentId: categoryForm.parentId || "",
          created_at: new Date().toISOString() 
        }]);
      if (error) throw error;

      addToast(`Category "${trimmedName}" created successfully!`, "success");
      setCategoryForm({ name: "", img: "", parentId: "" });
    } catch (error) {
      addToast("Failed to create category.", "error");
      handleSupabaseError(error, OperationType.WRITE, "categories", user?.id, user?.email);
    }
  };

  const handleUpdateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingCategory) return;
    
    const trimmedName = categoryForm.name.trim();
    if (!trimmedName) {
      addToast("Category name cannot be empty.", "error");
      return;
    }

    try {
      const { error } = await supabase
        .from('categories')
        .update({
          name: trimmedName,
          img: categoryForm.img,
          parentId: categoryForm.parentId || "",
          updated_at: new Date().toISOString()
        })
        .eq('id', editingCategory.id);
      if (error) throw error;

      addToast(`Category "${trimmedName}" updated!`, "success");
      setEditingCategory(null);
      setCategoryForm({ name: "", img: "", parentId: "" });
    } catch (error: any) {
      addToast(`Update failed: ${error.message}`, "error");
      handleSupabaseError(error, OperationType.WRITE, `categories/${editingCategory.id}`, user?.id, user?.email);
    }
  };

  const handleDeleteCategory = async (id: string, name: string) => {
    if (!isAdmin) {
      addToast("Unauthorized: Admin Access Required", "error");
      return;
    }
    if (!id) {
      addToast("Error: Missing database ID.", "error");
      return;
    }
    
    try {
      const { error } = await supabase
        .from('categories')
        .delete()
        .eq('id', id);
      if (error) throw error;
      addToast(`Category "${name}" deleted.`, "success");
    } catch (error: any) {
      addToast(`Delete failed: ${error.message}`, "error");
      handleSupabaseError(error, OperationType.DELETE, `categories/${id}`, user?.id, user?.email);
    }
  };

  const handleCreateFeaturedCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      addToast("Unauthorized: Admin Access Required", "error");
      return;
    }
    try {
      let imgToSave = featuredCategoryForm.img;
      if (imgToSave.startsWith('data:')) {
        const url = await uploadImageDataUrl(imgToSave, 'categories/banner');
        if (url) imgToSave = url;
      }
      const { data, error } = await supabase
        .from('featured_categories')
        .insert([{
          ...featuredCategoryForm,
          img: imgToSave,
          order: featuredCategories.length + 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }])
        .select('*')
        .single();
      if (error) throw error;

      addToast("New Banner created successfully!", "success");
      setFeaturedCategories(prev => [...prev, data]);
      setEditingFeaturedCategory(null);
      setFeaturedCategoryForm({ name: "", img: "", count: "" });
    } catch (error) {
      addToast("Failed to create banner.", "error");
      handleSupabaseError(error, OperationType.WRITE, "featured_categories", user?.id, user?.email);
    }
  };

  const handleDeleteFeaturedCategory = async (id: string, name: string) => {
    if (!isAdmin) {
      addToast("Unauthorized", "error");
      return;
    }
    try {
      const { error } = await supabase
        .from('featured_categories')
        .delete()
        .eq('id', id);
      if (error) throw error;
      addToast("Banner removed.", "success");
      setFeaturedCategories(prev => prev.filter(c => c.id !== id));
    } catch (error) {
      addToast("Failed to delete banner.", "error");
      handleSupabaseError(error, OperationType.DELETE, "featured_categories", user?.id, user?.email);
    }
  };

  const handleUpdateFeaturedCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingFeaturedCategory) return;
    try {
      let imgToSave = featuredCategoryForm.img;
      if (imgToSave.startsWith('data:')) {
        const url = await uploadImageDataUrl(imgToSave, `categories/${editingFeaturedCategory.id}`);
        if (url) imgToSave = url;
      }
      const updatedData = {
        ...featuredCategoryForm,
        img: imgToSave,
        updated_at: new Date().toISOString()
      };
      const { data, error } = await supabase
        .from('featured_categories')
        .update(updatedData)
        .eq('id', editingFeaturedCategory.id)
        .select('*')
        .single();
      if (error) throw error;

      setFeaturedCategories(prev => prev.map(c => c.id === editingFeaturedCategory.id ? data : c));
      addToast(`Banner "${featuredCategoryForm.name}" updated!`, "success");
      setEditingFeaturedCategory(null);
      setFeaturedCategoryForm({ name: "", img: "", count: "" });
    } catch (error) {
      addToast("Update failed.", "error");
      handleSupabaseError(error, OperationType.WRITE, "featured_categories", user?.id, user?.email);
    }
  };

  const handleApplyPromo = () => {
    if (promoInput.toUpperCase() === 'POKEZARD10') {
      setAppliedPromo({ code: 'POKEZARD10', discount: 10 });
      setPromoInput("");
    } else {
      alert("Invalid Promo Code");
    }
  };

  // Pre-fill checkout from profile
  useEffect(() => {
    if (userProfile || user) {
      setProfileForm(prev => ({
        displayName: userProfile?.display_name || userProfile?.displayName || user?.user_metadata?.full_name || prev.displayName,
        photoURL: userProfile?.photo_url || userProfile?.photoURL || user?.user_metadata?.avatar_url || prev.photoURL,
        phone: userProfile?.phone || prev.phone,
        address: userProfile?.address || prev.address,
        bio: userProfile?.bio || prev.bio
      }));
      setCheckoutDetails(prev => ({
        ...prev,
        fullName: userProfile?.display_name || userProfile?.displayName || user?.user_metadata?.full_name || prev.fullName,
        phone: userProfile?.phone || prev.phone,
        address: userProfile?.address || prev.address
      }));
    }
  }, [userProfile, user]);

  const addToCart = (product: Product, quantity: number = 1) => {
    const stock = product.stock || 0;
    if (stock <= 0) {
      alert("This item is currently out of stock.");
      return;
    }

    setCart(prev => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        if (existing.quantity + quantity > stock) {
          addToast(`Maximum available stock (${stock}) already in cart.`, 'error');
          return prev;
        }
        addToast(`Success! Added ${quantity} "${product.name}" to Cart.`, 'success');
        return prev.map(item => 
          item.id === product.id ? { ...item, quantity: item.quantity + quantity } : item
        );
      }
      addToast(`"${product.name}" safely stored in your Cart.`, 'success');
      return [...prev, { ...product, quantity }];
    });
    setIsCartOpen(true);
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const currentProduct = products.find(p => p.id === id);
        const currentStock = currentProduct?.stock ?? item.stock ?? 0;
        const newQty = Math.max(0, item.quantity + delta);
        
        if (delta > 0 && newQty > currentStock) {
          addToast(`Maximum available stock reached for ${item.name}`, 'error');
          return { ...item, stock: currentStock }; // sync stock while returning
        }
        
        return { ...item, quantity: newQty, stock: currentStock };
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();

    if (checkoutDetails.phone.replace(/[\s-]/g, '').length < 11) {
      addToast("Please enter a valid 11-digit phone number.", "error");
      return;
    }

    if (paymentMethod === 'bkash') {
      if (checkoutDetails.senderNumber.replace(/[\s-]/g, '').length < 11) {
        addToast("Please enter a valid bKash sender number.", "error");
        return;
      }
      if (checkoutDetails.transactionId.trim().length < 6) {
        addToast("Please enter a valid Transaction ID.", "error");
        return;
      }
    }

    const newId = `#PX-${Math.floor(100000 + Math.random() * 900000)}`;
    const itemsPayload = cart.map(item => ({
      id: item.id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      image: item.image
    }));
    
    // Embed missing columns directly into the JSONB array since Supabase lacks these columns
    if (paymentMethod === 'bkash') {
       itemsPayload.push({
         isMetadata: true,
         transactionId: checkoutDetails.transactionId,
         senderNumber: checkoutDetails.senderNumber
       } as any);
    }

    const newOrder = {
      id: newId,
      cart: itemsPayload,
      customerName: checkoutDetails.fullName,
      phone: checkoutDetails.phone,
      address: checkoutDetails.address,
      district: selectedDistrict,
      total: totalWithShipping,
      status: 'Placed',
      paymentMethod,
      paymentAmountType,
      user_id: user?.id || null,
      courier: selectedDistrict === 'Dhaka' ? 'Pathao Courier' : 'Steadfast Courier',
      steps: [
        { name: 'Order Placed', date: new Date().toLocaleDateString(), status: 'completed' },
        { name: 'Processing', date: 'Pending', status: 'current' },
        { name: 'Shipped', date: '-', status: 'pending' },
        { name: 'Delivered', date: '-', status: 'pending' },
      ],
      created_at: new Date().toISOString()
    };

    try {
      // 1. Save to Supabase
      const { error: orderError } = await supabase
        .from('orders')
        .insert([newOrder]);
      
      if (orderError) throw orderError;

      // 2. Decrement Inventory for each item
      for (const item of cart) {
        const { data: prodData, error: prodFetchError } = await supabase
          .from('products')
          .select('stock')
          .eq('id', item.id)
          .single();
        
        if (!prodFetchError && prodData) {
          const currentStock = prodData.stock || 0;
          const newStock = Math.max(0, currentStock - item.quantity);
          await supabase
            .from('products')
            .update({
              stock: newStock,
              inStock: newStock > 0,
              updated_at: new Date().toISOString()
            })
            .eq('id', item.id);
        }
      }
      
      // Update local state for immediate feedback
      const displayItems = newOrder.cart.filter(item => !item.isMetadata);
      const mappedNewOrder = {
        ...newOrder,
        items: displayItems,
        date: new Date().toLocaleDateString(),
        customer: {
          fullName: newOrder.customerName,
          phone: newOrder.phone,
          address: newOrder.address,
          district: newOrder.district,
          transactionId: checkoutDetails.transactionId,
          senderNumber: checkoutDetails.senderNumber,
        }
      };
      setOrders(prev => [mappedNewOrder, ...prev]);
      setLastOrderId(newId);
      setIsOrderPlaced(true);
      setCart([]);
      setCheckoutDetails({ fullName: "", phone: "", address: "", transactionId: "", senderNumber: "" });
    } catch (error: any) {
      addToast(error?.message || "Error placing order. Please try again.", "error");
      handleSupabaseError(error, OperationType.WRITE, "orders", user?.id, user?.email);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, newStatus: string, courier?: string) => {
    if (!isAdmin) return;
    try {
      const { data: currentOrder, error: fetchError } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single();
      
      if (fetchError) throw fetchError;

      let steps = currentOrder.steps || [];
      const now = new Date().toLocaleDateString();
      const orderDate = currentOrder.created_at ? new Date(currentOrder.created_at).toLocaleDateString() : now;
      
      // A helper to get the existing date for a step to preserve history
      const getDateFor = (stepName: string) => {
         const existing = steps.find((s: any) => s.name === stepName);
         return existing && existing.date !== '-' && existing.date !== 'Pending' && existing.date !== 'In Transition' && existing.date !== 'Out for Delivery' ? existing.date : now;
      };

      if (newStatus === 'Placed') {
         steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Processing', date: 'Pending', status: 'current' },
          { name: 'Shipped', date: '-', status: 'pending' },
          { name: 'Delivered', date: '-', status: 'pending' },
         ];
      } else if (newStatus === 'Awaiting Payment Confirmation') {
         steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Payment Confirmation', date: now, status: 'current' },
          { name: 'Processing', date: 'Pending', status: 'pending' },
          { name: 'Shipped', date: '-', status: 'pending' },
          { name: 'Delivered', date: '-', status: 'pending' },
         ];
      } else if (newStatus === 'Processing') {
         steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Processing', date: now, status: 'current' },
          { name: 'Shipped', date: 'In Transition', status: 'pending' },
          { name: 'Delivered', date: '-', status: 'pending' },
         ];
      } else if (newStatus === 'Approved') {
         steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Processing', date: getDateFor('Processing'), status: 'completed' },
          { name: 'Approved', date: now, status: 'completed' },
          { name: 'Shipped', date: 'In Transition', status: 'current' },
          { name: 'Delivered', date: '-', status: 'pending' },
         ];
      } else if (newStatus === 'Partially Shipped') {
         steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Processing', date: getDateFor('Processing'), status: 'completed' },
          { name: 'Partially Shipped', date: now, status: 'current' },
          { name: 'Delivered', date: '-', status: 'pending' },
         ];
      } else if (newStatus === 'Shipped') {
        steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Processing', date: getDateFor('Processing'), status: 'completed' },
          { name: 'Shipped', date: now, status: 'completed' },
          { name: 'Delivered', date: 'Out for Delivery', status: 'current' },
        ];
      } else if (newStatus === 'Delivered') {
        steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Processing', date: getDateFor('Processing'), status: 'completed' },
          { name: 'Shipped', date: getDateFor('Shipped'), status: 'completed' },
          { name: 'Delivered', date: now, status: 'completed' },
        ];
      } else if (newStatus === 'On Hold') {
         steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'On Hold', date: now, status: 'failed' } // styled like failed/paused
         ];
      } else if (newStatus === 'Cancelled') {
        steps = [
          { name: 'Order Placed', date: orderDate, status: 'completed' },
          { name: 'Cancelled', date: now, status: 'failed' }
        ];
      }

      const updateData: any = { 
        status: newStatus,
        steps: steps.length > 0 ? steps : undefined,
        updated_at: new Date().toISOString()
      };
      if (courier) updateData.courier = courier;

      const { error } = await supabase
        .from('orders')
        .update(updateData)
        .eq('id', orderId);
      
      if (error) throw error;
      addToast(`Order updated to ${newStatus}${courier ? ` via ${courier}` : ''}`, 'success');
    } catch (error) {
      addToast(`Error updating order: ${error instanceof Error ? error.message : String(error)}`, 'error');
      handleSupabaseError(error, OperationType.UPDATE, `orders/${orderId}`, user?.id, user?.email);
    }
  };

  const toggleProductStock = async (productId: string, currentStatus: boolean) => {
    if (!isAdmin) return;
    const nextInStock = !currentStatus;
    const nextStock = nextInStock ? 10 : 0;
    const updatedAt = new Date().toISOString();
    try {
      const { error } = await supabase
        .from('products')
        .update({
          stock: nextStock,
          inStock: nextInStock,
          updated_at: updatedAt
        })
        .eq('id', productId);
      
      if (error) throw error;
      setProducts(prev => {
        const next = prev.map(p =>
          p.id === productId
            ? { ...p, stock: nextStock, inStock: nextInStock, updated_at: updatedAt }
            : p
        );
        productsRef.current = next;
        cacheSet('products_v1', next);
        return next;
      });
      addToast(`Product set to ${nextInStock ? 'In Stock' : 'Out of Stock'}`, "success");
    } catch (error) {
      addToast("Failed to update stock status.", "error");
      handleSupabaseError(error, OperationType.WRITE, `products/${productId}`, user?.id, user?.email);
    }
  };

  const performOrderTracking = async (id: string) => {
    const cleanInput = id.trim().toUpperCase();
    const orderId = cleanInput.startsWith('#') ? cleanInput : `#${cleanInput}`;
    
    // Check local first to show something immediately
    const foundLocal = orders.find(o => o.id.toUpperCase() === orderId);
    if (foundLocal) {
      setTrackingResult(foundLocal);
    }

    // Always fetch from Supabase for the most up-to-date status
    try {
      addToast("Synchronizing with Vault...", "info");
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single();
      if (!error && data) {
        setTrackingResult(data);
        addToast("Status updated!", "success");
      } else if (!foundLocal) {
        addToast("Order ID not found in database.", "error");
      }
    } catch (error) {
      if (!foundLocal) {
        addToast("Connection error. Check your ID.", "error");
      }
    }
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    await performOrderTracking(trackingIdInput);
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 selection:bg-[#FBD641] selection:text-[#2A599D]">
      {/* --- Navigation --- */}
      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-gray-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4">
          <button
            type="button"
            onClick={handleLogoClick}
            className="flex items-center gap-2 cursor-pointer group shrink-0 focus:outline-none"
            aria-label="Pokezard home"
          >
            <img
              src="/pokezard-mark.png"
              alt=""
              width="36"
              height="37"
              decoding="async"
              className="h-9 w-auto object-contain transition-transform duration-200 group-hover:scale-105"
            />
            <img
              src="/pokezard-wordmark.png"
              alt="Pokezard"
              width="124"
              height="22"
              decoding="async"
              className="hidden sm:block h-[21px] w-auto object-contain group-hover:opacity-80 transition-opacity"
            />
          </button>

          <form
            className="flex-1 max-w-md relative group"
            onSubmit={(e) => {
              e.preventDefault();
              if (currentView !== 'home') setCurrentView('home');
              document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-brand transition-colors pointer-events-none" />
            <input 
              type="text" 
              placeholder="Search cards, packs, accessories..." 
              id="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-gray-100/90 hover:bg-gray-100 focus:bg-white border border-transparent focus:border-brand/30 rounded-full py-2 pl-10 pr-9 focus:ring-2 focus:ring-brand/15 outline-none transition-all placeholder:text-gray-400 text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setCurrentView('profile')}
                className="flex items-center gap-2 p-1 rounded-2xl hover:bg-gray-100 transition-colors cursor-pointer group"
              >
                <div className="w-9 h-9 rounded-xl border border-gray-200 overflow-hidden bg-gray-50">
                   <img 
                      src={userProfile?.photoURL || user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(userProfile?.displayName || user.user_metadata?.full_name || user.email || 'Member')}`} 
                      className="w-full h-full object-cover" 
                      alt="" 
                   />
                </div>
                <div className="hidden md:block pr-2 text-left">
                   <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 group-hover:text-[#2A599D] transition-colors">Account</p>
                   <p className="text-xs font-bold text-gray-900 leading-none">{userProfile?.displayName || user.user_metadata?.full_name?.split(' ')[0] || 'Member'}</p>
                </div>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button 
                  onClick={() => {
                    setAuthMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="hidden sm:block px-3.5 py-2 text-xs font-bold text-gray-600 hover:text-[#2A599D] transition-colors"
                >
                  Log In
                </button>
                <button 
                  onClick={() => {
                    setAuthMode('signup');
                    setIsAuthModalOpen(true);
                  }}
                  className="px-4 sm:px-5 py-2 rounded-xl bg-[#2A599D] hover:bg-[#224a84] text-[#FBD641] text-xs font-bold shadow-sm active:scale-[0.98] transition-all"
                >
                  Sign Up
                </button>
              </div>
            )}

            <button 
              onClick={() => setIsCartOpen(true)}
              aria-label={`Open shopping cart (${cartCount} items)`}
              className="relative p-2.5 bg-white border border-gray-200 rounded-xl hover:border-[#2A599D] transition-colors group"
            >
              <ShoppingBag className="w-5 h-5 text-gray-700 group-hover:text-[#2A599D] transition-colors" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 bg-[#E53935] text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white shadow-sm">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </nav>

      <main>
        {currentView === 'home' ? (
          <>
            {/* --- Hero Section --- */}
        <section className="relative min-h-[460px] h-[64vh] max-h-[640px] flex items-center overflow-hidden bg-gray-950">
          <img 
            src="https://images.unsplash.com/photo-1613771404721-1f92d799e49f?auto=format&fit=crop&q=75&w=1400&fm=webp" 
            className="absolute inset-0 w-full h-full object-cover opacity-55"
            alt="Trading card collection background"
            fetchPriority="high"
            decoding="async"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-gray-950/95 via-gray-950/65 to-gray-950/20" />
          
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 relative z-10 text-white">
            <motion.div 
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="max-w-2xl"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 border border-white/15 backdrop-blur-sm rounded-full text-brand-light text-[11px] font-bold tracking-widest uppercase mb-5">
                <span className="w-1.5 h-1.5 bg-brand-light rounded-full" />
                Special Edition Collection
              </div>
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-black mb-5 tracking-tight leading-[1.08]">
                Ultimate Destination For Your{" "}
                <span className="text-brand-light">Collection.</span>
              </h1>
              <p className="text-base sm:text-lg text-gray-300 mb-8 max-w-lg leading-relaxed">
                Rare single cards, sealed booster packs, and collector protection delivered across Bangladesh.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <a 
                  href="#products"
                  className="inline-flex items-center gap-2.5 bg-brand-light hover:bg-[#ffe161] text-gray-950 px-7 py-3.5 rounded-xl font-bold text-sm transition-colors shadow-lg group active:scale-[0.98]"
                >
                  Explore Vault
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </a>
                <span className="px-4 py-2.5 bg-white/5 border border-white/15 rounded-xl text-xs font-medium text-gray-200">
                  Trusted by Bangladeshi Collectors
                </span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* --- Quick Selection (Sub Section) --- */}
        <section className="py-12 sm:py-16 bg-white border-b border-gray-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-8">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand mb-1.5">Exclusive Collections</p>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-gray-900">Shop by Category</h2>
              </div>
              {selectedMainCategory && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMainCategory(null);
                    setSelectedCategory("All");
                  }}
                  className="text-xs font-bold text-brand hover:underline self-start sm:self-auto"
                >
                  Clear category
                </button>
              )}
            </div>
            <div className={`grid gap-4 sm:gap-5 ${featuredLoading ? 'grid-cols-2 lg:grid-cols-4' : featuredGridCols}`}>
              {featuredLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-40 sm:h-44 rounded-2xl bg-gray-100 animate-pulse" />
                ))
              ) : featuredCategories.length > 0 ? featuredCategories.map((sub, idx) => (
                <motion.button
                  type="button"
                  key={sub.id || `featured-${sub.name}-${idx}`}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.16) }}
                  onClick={() => {
                    setSelectedMainCategory(sub.name);
                    setSelectedCategory("All");
                    setIsFilterVisible(true);
                    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`group relative h-40 sm:h-44 rounded-2xl overflow-hidden cursor-pointer text-left border transition-all duration-200 ${
                    selectedMainCategory === sub.name
                      ? 'border-brand ring-2 ring-brand/20 shadow-md'
                      : 'border-gray-200/70 shadow-sm hover:shadow-lg hover:-translate-y-0.5'
                  }`}
                >
                  <img
                    src={sub.img}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    alt={sub.name}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-gray-950/85 via-gray-950/25 to-transparent" />
                  <div className="absolute inset-0 p-5 flex flex-col justify-end">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-brand-light mb-0.5">{sub.count}</span>
                    <h3 className="text-lg sm:text-xl font-black text-white tracking-tight leading-tight">{sub.name}</h3>
                  </div>
                  <div className="absolute top-3.5 right-3.5 w-8 h-8 bg-white/15 backdrop-blur-sm rounded-full flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </motion.button>
              )) : (
                <div className="col-span-full py-10 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                  <p className="text-gray-400 text-xs font-medium">
                    No featured categories yet. {isAdmin ? "Add them in the admin Categories tab." : "Check back soon for curated collections."}
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* --- Categories & Filters --- */}
        <AnimatePresence>
          {isFilterVisible && (
            <motion.section 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              id="categories" 
              className="bg-white border-b border-gray-100 overflow-hidden"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-3.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMainCategory(null);
                        setSelectedCategory("All");
                      }}
                      className={`flex-shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                        !selectedMainCategory
                          ? "bg-brand text-white shadow-sm"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                      }`}
                    >
                      All
                    </button>
                    {mainCategoryOptions.map((catName: string) => (
                      <button
                        type="button"
                        key={`main-filter-${catName}`}
                        onClick={() => {
                          setSelectedMainCategory(catName);
                          setSelectedCategory("All");
                        }}
                        className={`flex-shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                          selectedMainCategory === catName
                            ? "bg-brand text-white shadow-sm"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                        }`}
                      >
                        {catName}
                      </button>
                    ))}
                  </div>
                  <button 
                    onClick={() => setIsFilterVisible(false)}
                    aria-label="Close filters"
                    className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {categories.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 shrink-0 mr-1">Sub:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory("All")}
                      className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        selectedCategory === "All"
                          ? "bg-gray-900 text-white"
                          : "bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200/70"
                      }`}
                    >
                      All
                    </button>
                    {categories.map((cat: string) => (
                      <button
                        type="button"
                        key={`sub-filter-${cat}`}
                        onClick={() => setSelectedCategory(cat)}
                        className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          selectedCategory === cat
                            ? "bg-gray-900 text-white"
                            : "bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200/70"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
                  <button 
                    onClick={() => setSortOrder('default')}
                    className={`flex-shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                      sortOrder === 'default' 
                        ? "bg-[#FBD641] text-[#2A599D]" 
                        : "bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200/70"
                    }`}
                  >
                    Latest
                  </button>
                  
                  <button 
                    onClick={() => setSortOrder('low-to-high')}
                    className={`flex-shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                      sortOrder === 'low-to-high' 
                        ? "bg-[#FBD641] text-[#2A599D]" 
                        : "bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200/70"
                    }`}
                  >
                    <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                    Price: Low
                  </button>

                  <button 
                    onClick={() => setSortOrder('high-to-low')}
                    className={`flex-shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                      sortOrder === 'high-to-low' 
                        ? "bg-[#FBD641] text-[#2A599D]" 
                        : "bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200/70"
                    }`}
                  >
                    <ArrowDownNarrowWide className="w-3.5 h-3.5" />
                    Price: High
                  </button>

                  <div className="w-px h-5 bg-gray-200 mx-1 hidden sm:block" />

                  <button 
                    onClick={() => setShowOnlyInStock(!showOnlyInStock)}
                    className={`flex-shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 ${
                      showOnlyInStock 
                        ? "bg-green-600 text-white" 
                        : "bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200/70"
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${showOnlyInStock ? "bg-white border-white" : "bg-white border-gray-300"}`}>
                      {showOnlyInStock && <Check className="w-2.5 h-2.5 text-green-600" />}
                    </span>
                    In Stock Only
                  </button>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* --- Product Grid --- */}
        <section id="products" className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-gray-900">
                {selectedMainCategory ? selectedMainCategory : "Featured Collection"}
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                {loading
                  ? "Loading collection..."
                  : productsError
                  ? "Could not reach the store catalog."
                  : `${filteredProducts.length} ${filteredProducts.length === 1 ? "item" : "items"}${selectedCategory !== "All" ? ` in ${selectedCategory}` : " curated for collectors"}`}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {(selectedMainCategory || selectedCategory !== 'All' || searchQuery || showOnlyInStock) && (
                <button 
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedMainCategory(null);
                    setSelectedCategory('All');
                    setShowOnlyInStock(false);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 bg-white border border-gray-200 hover:border-gray-300 transition-colors"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsFilterVisible(prev => !prev)}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                  isFilterVisible
                    ? "bg-brand text-white border-brand"
                    : "bg-white text-gray-700 border-gray-200 hover:border-brand hover:text-brand"
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                {isFilterVisible ? "Hide Filters" : "Filter & Sort"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-3 animate-pulse">
                  <div className="aspect-[4/5] bg-gray-100 rounded-xl" />
                  <div className="h-3 bg-gray-100 rounded w-1/3" />
                  <div className="h-4 bg-gray-100 rounded w-4/5" />
                  <div className="h-5 bg-gray-100 rounded w-1/3" />
                </div>
              ))
            ) : productsError ? (
              <div className="col-span-full py-16 text-center bg-white rounded-2xl border border-gray-200/80 shadow-sm flex flex-col items-center justify-center px-6">
                <p className="text-gray-900 font-bold text-base mb-1">Couldn't load products</p>
                <p className="text-gray-500 text-sm mb-5 max-w-md">{productsError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    fetchProducts();
                  }}
                  className="px-6 py-2.5 bg-[#2A599D] text-[#FBD641] text-xs font-bold rounded-xl hover:opacity-90 active:scale-[0.98] transition-all"
                >
                  Retry
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="col-span-full py-16 text-center bg-white rounded-2xl border border-gray-200/80 shadow-sm flex flex-col items-center justify-center px-6">
                 <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mb-3">
                    <Search className="w-5 h-5 text-gray-400" />
                 </div>
                 <p className="text-gray-700 font-bold mb-1">No products found</p>
                 <p className="text-gray-400 text-sm mb-5">Try clearing your search or choosing another category.</p>
                 <button 
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("All");
                    setSelectedMainCategory(null);
                    setShowOnlyInStock(false);
                  }}
                  className="px-6 py-2.5 bg-[#2A599D] text-[#FBD641] text-xs font-bold rounded-xl hover:opacity-90 active:scale-[0.98] transition-all"
                 >
                   Clear All Filters
                 </button>
              </div>
            ) : (
              filteredProducts.map((product, idx) => {
                const isOutOfStock = !product.inStock || product.stock === 0;
                const isLowStock = !isOutOfStock && product.stock <= 5;
                return (
                <motion.button
                  type="button"
                  key={product.id}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.22, delay: Math.min(idx * 0.02, 0.12) }}
                  onClick={() => setSelectedProduct(product)}
                  className="product-card-cv group text-left cursor-pointer bg-white rounded-2xl p-2.5 sm:p-3 border border-gray-200/80 hover:border-brand/40 hover:shadow-lg transition-all duration-200 flex flex-col focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  <div className="aspect-[4/5] w-full overflow-hidden bg-gray-100 rounded-xl mb-3 relative">
                    {product.image ? (
                      <img 
                        src={product.image} 
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        className={`w-full h-full object-contain p-1.5 transition-transform duration-300 group-hover:scale-105 ${isOutOfStock ? "opacity-50 grayscale" : ""}`}
                      />
                    ) : (
                      <div className="w-full h-full animate-pulse bg-gradient-to-br from-gray-100 via-gray-200/70 to-gray-100" />
                    )}
                    
                    {(isOutOfStock || isLowStock) && (
                      <div className="absolute top-2 left-2">
                        {isOutOfStock ? (
                          <span className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold uppercase tracking-wide rounded-md shadow-sm">
                            Sold Out
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-amber-500 text-white text-[10px] font-bold uppercase tracking-wide rounded-md shadow-sm">
                            Only {product.stock} left
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="px-1 flex-1 flex flex-col">
                    <p className="text-[10px] font-bold text-brand/70 uppercase tracking-wider mb-1 truncate">{product.category || product.mainCategory || "Collectible"}</p>
                    <h3 className="text-sm sm:text-[15px] font-bold tracking-tight text-gray-900 group-hover:text-[#2A599D] transition-colors line-clamp-2 min-h-[2.4rem] leading-snug">
                      {product.name}
                    </h3>
                    <div className="flex items-center justify-between mt-auto pt-2.5">
                      <Price amount={product.price} className="text-[#2A599D] text-sm sm:text-base" />
                      <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center group-hover:bg-[#FBD641] transition-colors shrink-0">
                        <ChevronRight className="w-4 h-4 text-gray-500 group-hover:text-[#2A599D]" />
                      </div>
                    </div>
                  </div>
                </motion.button>
              );})
            )}
          </div>
        </section>
          </>
        ) : (
          <div className="bg-white min-h-screen">
            <div className="max-w-7xl mx-auto px-4 py-12">
               <button 
                  onClick={() => setCurrentView('home')}
                  className="flex items-center gap-2 mb-12 text-gray-400 hover:text-[#2A599D] transition-colors group"
               >
                 <div className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center group-hover:bg-[#FBD641]/20 transition-colors">
                    <ChevronLeft className="w-5 h-5" />
                 </div>
                 <span className="text-[10px] font-black uppercase tracking-widest">Return to Vault</span>
               </button>

               <div className="max-w-5xl mx-auto">
                {!user ? (
                   <div className="text-center py-20 bg-gray-50 rounded-[3rem] border-2 border-dashed border-gray-200">
                      <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center mx-auto mb-8 shadow-xl">
                        <User className="w-10 h-10 text-gray-300" />
                      </div>
                      <h2 className="text-4xl font-black italic uppercase tracking-tighter text-gray-900 mb-4">Neural Gateway</h2>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-[0.2em] mb-12">Authorized Access Only. Please verify your credentials.</p>
                      
                      <div className="space-y-6 max-w-sm mx-auto">
                        <button 
                          onClick={() => signInWithGoogle()}
                          className="w-full flex items-center justify-center gap-4 bg-white border-2 border-gray-100 px-8 py-5 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-xl shadow-gray-200/50 hover:bg-gray-50 active:scale-95 transition-all"
                        >
                          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/smartlock/icon_google.svg" className="w-5 h-5" alt="" />
                          Connect with Google
                        </button>

                        <div className="relative py-4">
                           <div className="absolute inset-x-0 top-1/2 h-px bg-gray-200" />
                           <span className="relative bg-gray-50 px-4 text-[9px] font-black text-gray-400 uppercase tracking-widest">Global Order Search</span>
                        </div>

                        <form onSubmit={handleTrackOrder} className="flex gap-2">
                           <input 
                              required 
                              type="text" 
                              value={trackingIdInput}
                              onChange={(e) => setTrackingIdInput(e.target.value)}
                              placeholder="Order ID..."
                              className="flex-1 bg-white border border-gray-200 rounded-2xl px-6 py-4 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-100"
                           />
                           <button 
                              type="submit"
                              className="bg-[#2A599D] text-white px-8 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-blue-100"
                           >
                              Locate
                           </button>
                        </form>
                      </div>
                   </div>
                ) : (
                   <div className="space-y-10">
                  {/* User Profile Info */}
                  <div className="flex flex-col md:flex-row items-center gap-10 pb-12 border-b border-gray-100">
                    <div 
                      className={`relative group ${isEditingProfile ? 'cursor-pointer' : ''}`}
                      onClick={() => isEditingProfile && document.getElementById('profile-upload')?.click()}
                    >
                      <img 
                        src={profileForm.photoURL || user?.photoURL || `https://ui-avatars.com/api/?name=${user?.displayName}`} 
                        className="w-40 h-40 rounded-[3rem] shadow-2xl border-8 border-white object-cover" 
                        alt="" 
                      />
                      {isEditingProfile && (
                         <div className="absolute inset-0 bg-black/40 rounded-[3rem] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Upload className="text-white w-8 h-8" />
                         </div>
                      )}
                      <input 
                        id="profile-upload"
                        type="file" 
                        accept="image/*"
                        className="hidden" 
                        onChange={handleFileChange}
                      />
                    </div>
                    <div className="flex-1 text-center md:text-left">
                       {isEditingProfile ? (
                         <div className="space-y-6">
                           <div className="grid grid-cols-1 gap-4">
                             <input 
                                type="text" 
                                value={profileForm.displayName} 
                                onChange={(e) => setProfileForm({...profileForm, displayName: e.target.value})}
                                placeholder="Full Name"
                                className="text-4xl font-black italic uppercase tracking-tighter text-gray-900 bg-gray-50 border-none rounded-2xl px-6 py-4 w-full focus:ring-4 focus:ring-yellow-100"
                             />
                             <textarea 
                                value={profileForm.bio} 
                                onChange={(e) => setProfileForm({...profileForm, bio: e.target.value})}
                                placeholder="Your Bio / Story..."
                                className="text-base italic text-gray-500 bg-gray-50 border-none rounded-2xl px-6 py-4 w-full h-32 resize-none focus:ring-4 focus:ring-yellow-100"
                             />
                           </div>
                           <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                             <input 
                                type="text" 
                                value={profileForm.phone} 
                                onChange={(e) => setProfileForm({...profileForm, phone: e.target.value})}
                                placeholder="Phone Number"
                                className="text-sm font-bold text-gray-600 bg-gray-50 border-none rounded-2xl px-6 py-4 focus:ring-4 focus:ring-yellow-100"
                             />
                             <input 
                                type="text" 
                                value={profileForm.address} 
                                onChange={(e) => setProfileForm({...profileForm, address: e.target.value})}
                                placeholder="Delivery Address"
                                className="text-sm font-bold text-gray-600 bg-gray-50 border-none rounded-2xl px-6 py-4 focus:ring-4 focus:ring-yellow-100"
                             />
                           </div>
                           <div className="flex gap-4">
                             <button 
                                onClick={handleSaveProfile}
                                className="bg-[#2A599D] text-white px-10 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-blue-100 active:scale-95 transition-all"
                             >
                               Update Profile
                             </button>
                             <button 
                                onClick={() => setIsEditingProfile(false)}
                                className="bg-gray-50 text-gray-400 px-10 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all"
                             >
                               Cancel
                             </button>
                           </div>
                         </div>
                       ) : (
                         <>
                           <div className="flex items-center gap-3 mb-4 justify-center md:justify-start">
                             <div className="px-4 py-1 bg-yellow-400 text-blue-900 rounded-full text-[9px] font-black uppercase tracking-widest">Pro Member</div>
                             {isAdmin && <div className="px-4 py-1 bg-gray-900 text-white rounded-full text-[9px] font-black uppercase tracking-widest">Overseer</div>}
                           </div>
                           <h2 className="text-5xl font-black italic uppercase tracking-tighter text-gray-900 mb-4 leading-none">
                             {userProfile?.displayName || user?.displayName}
                           </h2>
                           <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-6">{user?.email}</p>
                           {userProfile?.bio && <p className="text-lg italic text-gray-500 mb-8 font-light max-w-2xl">"{userProfile.bio}"</p>}
                           
                           <div className="flex flex-wrap gap-4 justify-center md:justify-start">
                             <button 
                               onClick={() => setIsEditingProfile(true)}
                               className="flex items-center gap-3 bg-[#FBD641] text-[#2A599D] px-8 py-3.5 rounded-2xl text-[9px] font-black uppercase tracking-widest shadow-xl shadow-yellow-100 hover:shadow-yellow-200 transition-all"
                             >
                                <Edit2 className="w-4 h-4" /> Customize Identity
                             </button>
                             <button 
                               onClick={handleSignOut}
                               className="flex items-center gap-3 bg-gray-50 text-gray-500 px-8 py-3.5 rounded-2xl text-[9px] font-black uppercase tracking-widest hover:bg-red-50 hover:text-red-500 transition-colors"
                             >
                               <LogOut className="w-4 h-4" /> Disconnect
                             </button>
                             {isAdmin && (
                               <button 
                                 onClick={() => setIsAdminPanelOpen(true)}
                                 className="flex items-center gap-3 bg-gray-900 text-white px-8 py-3.5 rounded-2xl text-[9px] font-black uppercase tracking-widest hover:opacity-90 transition-colors"
                               >
                                 <ShieldCheck className="w-4 h-4" /> Neural Network
                               </button>
                             )}
                           </div>
                         </>
                       )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-10">
                    <div className="space-y-6">
                      <h3 className="text-xs font-black uppercase tracking-[0.2em] text-gray-400">Order Chronicle</h3>
                      <div className="space-y-4">
                        {userOrders.length > 0 ? (
                          userOrders.map((order) => (
                            <button 
                              key={order.id} 
                              onClick={() => performOrderTracking(order.id)}
                              className="w-full text-left p-6 bg-gray-50 rounded-3xl border border-gray-100 hover:border-[#2A599D]/20 hover:bg-white hover:shadow-xl hover:shadow-gray-200/50 transition-all group"
                            >
                               <div className="flex justify-between items-start mb-4">
                                  <div>
                                     <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Receipt ID</p>
                                     <p className="font-bold text-gray-900 tracking-tight group-hover:text-brand transition-colors">{order.id}</p>
                                  </div>
                                  <div className="text-right">
                                     <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Investment</p>
                                     <Price amount={order.total} className="text-[#2A599D] font-black" />
                                  </div>
                               </div>
                               <div className="flex gap-2">
                                  {order.items.map((item: any, idx: number) => (
                                     <img key={idx} src={item.image} className="w-12 h-12 rounded-xl object-cover bg-white p-1 border border-gray-100" />
                                  ))}
                               </div>
                            </button>
                          ))
                        ) : (
                          <div className="text-center py-12 bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                             <Package className="w-10 h-10 text-gray-300 mx-auto mb-4" />
                             <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">No Chronical Entries Found</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-6">
                      <h3 className="text-xs font-black uppercase tracking-[0.2em] text-gray-400">Vault Details</h3>
                      <div className="p-8 bg-[#2A599D] rounded-3xl text-white shadow-2xl shadow-blue-100 space-y-8">
                         <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                               <MapPin className="w-6 h-6 text-[#FBD641]" />
                            </div>
                            <div>
                               <p className="text-[9px] font-black uppercase tracking-widest text-white/50 mb-1">Primary Base</p>
                               <p className="font-bold tracking-tight">{userProfile?.address || "No address synchronized"}</p>
                            </div>
                         </div>
                         <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                               <Phone className="w-6 h-6 text-[#FBD641]" />
                            </div>
                            <div>
                               <p className="text-[9px] font-black uppercase tracking-widest text-white/50 mb-1">Encrypted Line</p>
                               <p className="font-bold tracking-tight">{userProfile?.phone || "No signal detected"}</p>
                            </div>
                         </div>
                         <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                               <ShieldCheck className="w-6 h-6 text-[#FBD641]" />
                            </div>
                            <div>
                               <p className="text-[9px] font-black uppercase tracking-widest text-white/50 mb-1">Security Status</p>
                               <p className="font-bold tracking-tight">{user?.emailVerified ? "Biometrically Verified" : "Verification Pending"}</p>
                            </div>
                         </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
             </div>
            </div>
          </div>
        )}
      </main>

      {/* --- Footer --- */}
      <footer className="bg-white border-t border-gray-200/70 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2">
            <button type="button" className="inline-flex items-center mb-4 cursor-pointer group" onClick={handleLogoClick} aria-label="Pokezard home">
              <img
                src="/pokezard-logo.png"
                alt="Pokezard"
                width="128"
                height="96"
                loading="lazy"
                decoding="async"
                className="h-24 w-auto object-contain transition-transform duration-200 group-hover:scale-105"
              />
            </button>
            <p className="text-gray-500 text-sm max-w-sm leading-relaxed">
              Your premier destination for rare TCG cards, sealed packs, and premium collectibles in Bangladesh.
            </p>
          </div>
          <div>
            <h4 className="font-bold mb-5 text-gray-900">Explore</h4>
            <ul className="space-y-3 text-gray-500 text-sm">
              <li><button type="button" className="hover:text-brand transition-colors" onClick={() => { setCurrentView('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Home</button></li>
              <li><a href="#products" className="hover:text-brand transition-colors" onClick={() => setCurrentView('home')}>Catalog</a></li>
              <li><button type="button" onClick={() => setCurrentView('profile')} className="hover:text-brand transition-colors">My Profile &amp; Orders</button></li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold mb-5 text-gray-900">Support</h4>
            <ul className="space-y-3 text-gray-500 text-sm">
              <li><a href="mailto:support@pokezard.com" className="hover:text-brand transition-colors">support@pokezard.com</a></li>
              <li><a href="tel:+8801234567890" className="hover:text-brand transition-colors">+880 1234 567890</a></li>
              <li>Dhaka, Bangladesh</li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 border-t border-gray-100 mt-14 pt-6 text-center text-gray-400 text-xs">
           &copy; {new Date().getFullYear()} Pokezard. All rights reserved.
        </div>
      </footer>

      {/* --- Product Details Modal --- */}
      <AnimatePresence>
        {selectedProduct && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedProduct(null)}
              className="absolute inset-0 bg-[#2A599D]/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-5xl bg-white rounded-3xl sm:rounded-[3rem] overflow-hidden shadow-2xl flex flex-col md:flex-row max-h-[90vh]"
            >
              <button 
                onClick={() => setSelectedProduct(null)}
                aria-label="Close product details"
                className="absolute top-4 right-4 sm:top-6 sm:right-6 z-10 p-2 sm:p-3 bg-white/90 backdrop-blur-md rounded-full shadow-md hover:bg-white transition-colors"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5 text-[#2A599D]" />
              </button>

              <div className="w-full md:w-1/2 h-[35vh] sm:h-[40vh] md:h-[70vh] shrink-0 bg-gray-50 relative group p-4">
                {(() => {
                  const modalImg = products.find(p => p.id === selectedProduct.id)?.image || selectedProduct.image;
                  return modalImg ? (
                    <img 
                      src={modalImg} 
                      className="w-full h-full object-contain cursor-pointer transition-transform duration-300" 
                      alt={selectedProduct.name} 
                      onClick={() => setZoomedImage(modalImg)}
                    />
                  ) : (
                    <div className="w-full h-full animate-pulse rounded-2xl bg-gradient-to-br from-gray-100 via-gray-200/70 to-gray-100" />
                  );
                })()}
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 pointer-events-none transition-colors duration-300 flex items-center justify-center">
                  <ZoomIn className="w-8 h-8 text-black/50 opacity-0 group-hover:opacity-100 transition-opacity duration-300 drop-shadow-md" />
                </div>
                <div className="absolute bottom-4 left-4 sm:bottom-8 sm:left-8 flex gap-2">
                   <div className="px-3 py-1 sm:px-4 sm:py-2 bg-white/80 backdrop-blur-md rounded-lg sm:rounded-xl text-[8px] sm:text-[10px] font-black uppercase tracking-widest text-[#2A599D] shadow-xl border border-white">
                      {selectedProduct.category}
                   </div>
                </div>
              </div>

              <div className="flex-1 p-5 sm:p-8 md:p-12 flex flex-col overflow-y-auto">
                <div className="mb-auto">
                  <div className="flex items-center gap-2 sm:gap-3 mb-4 sm:mb-6">
                    {(selectedProduct.stock > 0 && selectedProduct.inStock && !selectedProduct.isOutOfStock) ? (
                      <div className="px-3 py-1 sm:px-4 sm:py-1.5 bg-green-50 text-green-600 rounded-full text-[8px] sm:text-[10px] font-black uppercase tracking-widest border border-green-100 flex items-center gap-1.5 sm:gap-2">
                        <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> In Stock
                      </div>
                    ) : (
                      <div className="px-3 py-1 sm:px-4 sm:py-1.5 bg-red-50 text-red-500 rounded-full text-[8px] sm:text-[10px] font-black uppercase tracking-widest border border-red-100 flex items-center gap-1.5 sm:gap-2">
                        <X className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Stock Out
                      </div>
                    )}
                    {selectedProduct.stock > 0 && selectedProduct.stock <= 5 && !selectedProduct.isOutOfStock && (
                       <span className="text-[8px] sm:text-[10px] font-black text-orange-500 uppercase">Only {selectedProduct.stock} pieces left!</span>
                    )}
                  </div>

                  <h2 className="text-3xl sm:text-4xl md:text-5xl font-black italic uppercase tracking-tighter text-gray-900 leading-none mb-4 sm:mb-6">
                    {selectedProduct.name}
                  </h2>
                  
                  <div className="mb-6 sm:mb-8">
                    <Price amount={selectedProduct.price} className="text-3xl sm:text-4xl text-[#2A599D]" />
                  </div>

                  <div className="space-y-2 sm:space-y-4 mb-6 sm:mb-10">
                    <h3 className="text-[8px] sm:text-[10px] font-black uppercase tracking-widest text-gray-400">Description</h3>
                    <p className="text-gray-500 leading-relaxed text-xs sm:text-sm md:text-base font-light italic whitespace-pre-wrap">
                      {selectedProduct.description}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 sm:space-y-4 mb-6 sm:mb-8">
                  <h3 className="text-[8px] sm:text-[10px] font-black uppercase tracking-widest text-gray-400">Order Quantity</h3>
                  <div className="flex items-center gap-3 sm:gap-4">
                    <div className="flex items-center bg-gray-50 rounded-xl sm:rounded-2xl border border-gray-100 p-1">
                      <button 
                        onClick={() => setBuyQuantity(Math.max(1, buyQuantity - 1))}
                        className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg sm:rounded-xl hover:bg-white transition-colors text-gray-500"
                      >
                        -
                      </button>
                      <span className="w-8 sm:w-12 text-center text-sm sm:text-base font-black italic text-gray-900">{buyQuantity}</span>
                      <button 
                        onClick={() => {
                          if (buyQuantity < (selectedProduct.stock || 0)) {
                            setBuyQuantity(buyQuantity + 1);
                          } else {
                            addToast("Maximum stock reached.", "info");
                          }
                        }}
                        className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg sm:rounded-xl hover:bg-white transition-colors text-gray-500"
                      >
                        +
                      </button>
                    </div>
                    <p className="text-[8px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                       Subtotal: <Price amount={selectedProduct.price * buyQuantity} className="ml-1 text-sm sm:text-base" />
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <button 
                    disabled={!selectedProduct.inStock || selectedProduct.stock === 0 || selectedProduct.isOutOfStock}
                    onClick={() => {
                      addToCart(selectedProduct, buyQuantity);
                      setSelectedProduct(null);
                    }}
                    className="w-full h-12 sm:h-16 rounded-xl sm:rounded-2xl border-2 border-[#2A599D] text-[#2A599D] font-black uppercase tracking-widest text-[10px] sm:text-xs hover:bg-[#2A599D]/5 transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Add to Cart
                  </button>
                  <button 
                    disabled={!selectedProduct.inStock || selectedProduct.stock === 0 || selectedProduct.isOutOfStock}
                    onClick={() => {
                      addToCart(selectedProduct, buyQuantity);
                      setSelectedProduct(null);
                      setIsCheckoutOpen(true);
                    }}
                    className="w-full h-12 sm:h-16 rounded-xl sm:rounded-2xl bg-[#FBD641] text-[#2A599D] font-black uppercase tracking-widest text-[10px] sm:text-xs shadow-lg shadow-yellow-100 hover:shadow-yellow-200 transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Direct Buy Now
                  </button>
                </div>

                <div className="mt-8 pt-8 border-t border-gray-50 flex items-center gap-4">
                   <div className="flex -space-x-2">
                     <div className="w-8 h-8 rounded-full bg-blue-100 border-2 border-white" />
                     <div className="w-8 h-8 rounded-full bg-yellow-100 border-2 border-white" />
                     <div className="w-8 h-8 rounded-full bg-red-100 border-2 border-white" />
                   </div>
                   <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Authenticated by Pokezard HQ</p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Shopping Cart Drawer --- */}
      <AnimatePresence>
        {isCartOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCartOpen(false)}
              className="fixed inset-0 bg-gray-900/40 z-50 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 h-full w-full max-w-md bg-white/95 backdrop-blur-xl shadow-2xl z-50 flex flex-col border-l border-white/20 rounded-l-[2rem] sm:rounded-l-[3rem] overflow-hidden"
            >
              <div className="p-8 border-b border-gray-100 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">Your Cart</h2>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mt-1">{cartCount} items</p>
                </div>
                <button 
                  onClick={() => setIsCartOpen(false)}
                  aria-label="Close cart"
                  className="p-2.5 bg-gray-100 rounded-full transition-colors hover:bg-brand/10 hover:text-brand"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 space-y-8 no-scrollbar">
                {cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-20">
                    <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mb-6">
                      <ShoppingBag className="w-10 h-10 text-gray-300" />
                    </div>
                    <h3 className="text-xl font-bold mb-2">Cart is empty!</h3>
                    <p className="text-gray-400 text-sm max-w-[200px]">Start building your dream deck today.</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {cart.map((item) => (
                      <motion.div 
                        layout
                        key={item.id} 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        className="flex gap-5 group relative"
                      >
                        <div className="w-24 h-32 bg-gray-100 rounded-2xl overflow-hidden flex-shrink-0 shadow-sm border border-gray-50">
                          <img src={item.image} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" alt={item.name} />
                        </div>
                        <div className="flex-1 py-1 flex flex-col justify-between">
                          <div>
                            <div className="flex justify-between items-start">
                              <h4 className="font-bold text-base leading-tight pr-4">{item.name}</h4>
                              <button 
                                onClick={() => removeFromCart(item.id)}
                                className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-full transition-all"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <p className="text-xs text-brand font-bold mt-1">{item.category}</p>
                          </div>
                          
                          <div className="flex items-center justify-between">
                            <Price amount={item.price * item.quantity} className="text-lg text-gray-900" />
                            <div className="flex items-center bg-gray-50 rounded-xl p-1 border border-gray-100">
                              <button 
                                onClick={() => updateQuantity(item.id, -1)}
                                className="w-8 h-8 flex items-center justify-center hover:bg-white rounded-lg transition-colors text-gray-500"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                              <button 
                                onClick={() => updateQuantity(item.id, 1)}
                                className="w-8 h-8 flex items-center justify-center hover:bg-white rounded-lg transition-colors text-gray-500"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>

              {cart.length > 0 && (
                <div className="p-8 bg-white border-t border-gray-100 space-y-6">
                  <div className="space-y-3">
                    <div className="flex justify-between text-xl font-bold text-gray-900 border-b border-gray-50 pb-4">
                      <span>Subtotal:</span>
                      <Price amount={cartTotal} />
                    </div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest text-center mt-2 italic">
                      Shipping & discounts calculated at checkout
                    </p>
                  </div>
                  
                  <button 
                    onClick={() => {
                      setIsCartOpen(false);
                      setIsCheckoutOpen(true);
                    }}
                    id="checkout-trigger"
                    className="group w-full bg-gray-900 hover:bg-brand text-white py-5 rounded-[1.25rem] font-bold shadow-xl shadow-gray-200 transition-all flex items-center justify-center gap-3 relative overflow-hidden"
                  >
                    <span className="relative z-10">Proceed to Checkout</span>
                    <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform relative z-10" />
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-[shimmer_2s_infinite]" />
                  </button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* --- Checkout Modal --- */}
      <AnimatePresence>
        {isCheckoutOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isOrderPlaced && setIsCheckoutOpen(false)}
              className="absolute inset-0 bg-gray-900/40 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative bg-white w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-[2.5rem] shadow-2xl no-scrollbar"
            >
              <div className="p-6 sm:p-10">
                {isOrderPlaced ? (
                  <div className="py-20 text-center flex flex-col items-center">
                    <motion.div 
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="w-24 h-24 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-8"
                    >
                      <CheckCircle2 className="w-12 h-12" />
                    </motion.div>
                    <h2 className="text-4xl font-black mb-4 italic uppercase tracking-tighter text-gray-900">Order Success!</h2>
                    
                    <div className="bg-gray-50 p-6 rounded-3xl border border-gray-100 mb-8 w-full max-w-xs">
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Your Tracking ID</p>
                      <p className="text-2xl font-black text-brand tracking-tighter">{lastOrderId}</p>
                      <p className="text-[10px] text-gray-400 mt-4 font-bold">Please save this ID to track your order.</p>
                    </div>

                    <p className="text-gray-500 max-w-xs mx-auto">Your journey to becoming a Pokémon Master continues. Detailed instructions sent via SMS.</p>
                    
                    <button 
                      onClick={() => {
                        setIsCheckoutOpen(false);
                        setIsOrderPlaced(false);
                      }}
                      className="mt-8 text-xs font-black uppercase tracking-widest text-brand hover:underline"
                    >
                      Return to Shop
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10">
                     {/* Left: Customer Info */}
                     <div className="space-y-8">
                        <div>
                          <h2 className="text-3xl font-black italic uppercase tracking-tighter text-gray-900">Checkout</h2>
                          <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-1">Delivery Details</p>
                        </div>
                        
                        <form id="checkout-form" onSubmit={handleCheckout} className="space-y-6">
                           <div className="space-y-4">
                              <div className="space-y-2">
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">Full Name</label>
                                <input 
                                  required 
                                  type="text" 
                                  value={checkoutDetails.fullName}
                                  onChange={(e) => setCheckoutDetails({...checkoutDetails, fullName: e.target.value})}
                                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 outline-none focus:ring-2 focus:ring-brand transition-all text-sm font-medium" 
                                  placeholder="Your Full Name" 
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">Phone</label>
                                  <input 
                                    required 
                                    type="tel" 
                                    value={checkoutDetails.phone}
                                    onChange={(e) => setCheckoutDetails({...checkoutDetails, phone: e.target.value})}
                                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 outline-none focus:ring-2 focus:ring-brand transition-all text-sm font-medium" 
                                    placeholder="Your Contact Number" 
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">District</label>
                                  <select 
                                    required 
                                    value={selectedDistrict}
                                    onChange={(e) => setSelectedDistrict(e.target.value)}
                                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 outline-none focus:ring-2 focus:ring-brand transition-all text-sm font-bold"
                                  >
                                    {DISTRICTS.map(dist => (
                                      <option key={dist} value={dist}>{dist}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">Detailed Address</label>
                                <textarea 
                                  required 
                                  value={checkoutDetails.address}
                                  onChange={(e) => setCheckoutDetails({...checkoutDetails, address: e.target.value})}
                                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 outline-none focus:ring-2 focus:ring-brand transition-all text-sm font-medium h-24 resize-none" 
                                  placeholder="Your Delivery Address" 
                                />
                              </div>
                           </div>

                           <div className="space-y-6 pt-4">
                              <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-4">Payment Method</label>
                                <div className="space-y-3">
                                  {/* bKash Option */}
                                  <div 
                                    onClick={() => setPaymentMethod('bkash')}
                                    className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative overflow-hidden group ${paymentMethod === 'bkash' ? "border-brand bg-brand/5" : "border-gray-100 bg-gray-50 grayscale hover:grayscale-0"}`}
                                  >
                                    <div className="flex items-center justify-between relative z-10">
                                      <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-[#E2136E] rounded-xl flex items-center justify-center shadow-lg">
                                          <span className="text-white font-black text-xs">bKash</span>
                                        </div>
                                        <div>
                                          <p className="text-sm font-black">bKash Gateway</p>
                                          <p className="text-[10px] font-bold text-gray-400 uppercase">Fast & Secure</p>
                                        </div>
                                      </div>
                                      {paymentMethod === 'bkash' && <div className="w-5 h-5 rounded-full bg-brand flex items-center justify-center"><Check className="w-3 h-3 text-white" /></div>}
                                    </div>
                                  </div>

                                  {/* COD Option (Disabled) */}
                                  <div className="p-4 rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed">
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-gray-200 rounded-xl flex items-center justify-center">
                                          <ShoppingBag className="w-5 h-5 text-gray-400" />
                                        </div>
                                        <div>
                                          <p className="text-sm font-bold text-gray-400">Cash on Delivery</p>
                                          <p className="text-[9px] font-black text-red-500 uppercase tracking-tighter">Temporarily Unavailable</p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {paymentMethod === 'bkash' && (
                                <motion.div 
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  className="space-y-4 pt-2 border-t border-gray-100"
                                >
                                  <div className="bg-brand/5 p-4 rounded-2xl space-y-4 border border-brand/10">
                                     <div className="space-y-3">
                                        <p className="text-[11px] font-black text-gray-900 uppercase tracking-widest border-b border-brand/10 pb-2">Payment Instructions</p>
                                        <div className="bg-white p-3.5 rounded-xl shadow-sm border border-brand/10">
                                          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5">bKash Personal Number</p>
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <button
                                              type="button"
                                              onClick={handleCopyBkashNumber}
                                              title="Click to copy bKash number"
                                              className="text-lg font-black text-brand tracking-tight tabular-nums select-all text-left hover:opacity-80 transition-opacity cursor-pointer"
                                            >
                                              {BKASH_NUMBER}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={handleCopyBkashNumber}
                                              aria-label="Copy bKash personal number"
                                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 shrink-0 whitespace-nowrap cursor-pointer border ${
                                                copiedBkash
                                                  ? "bg-green-600 text-white border-green-600 shadow-sm"
                                                  : "bg-brand/10 text-brand border-brand/20 hover:bg-brand hover:text-white"
                                              }`}
                                            >
                                              {copiedBkash ? (
                                                <>
                                                  <Check className="w-3 h-3" />
                                                  <span>Copied</span>
                                                </>
                                              ) : (
                                                <>
                                                  <Copy className="w-3 h-3" />
                                                  <span>Copy</span>
                                                </>
                                              )}
                                            </button>
                                          </div>
                                          <p className="text-[11px] font-medium text-gray-600 mt-3 leading-relaxed">
                                            টাকা পাঠানোর পরে আপনার নম্বর এবং Transaction ID-টি নিচের বক্সে প্রদান করুন।
                                          </p>
                                        </div>
                                     </div>

                                     <div className="flex gap-2">
                                        <button 
                                          type="button"
                                          onClick={() => setPaymentAmountType('delivery')}
                                          className={`flex-1 py-3 px-1 rounded-xl text-[9px] font-black uppercase tracking-tighter transition-all border-2 ${paymentAmountType === 'delivery' ? "bg-brand text-white border-brand shadow-lg shadow-brand/20" : "bg-white text-gray-500 border-gray-100"}`}
                                        >
                                          Advance Delivery
                                        </button>
                                        <button 
                                          type="button"
                                          onClick={() => setPaymentAmountType('full')}
                                          className={`flex-1 py-3 px-1 rounded-xl text-[9px] font-black uppercase tracking-tighter transition-all border-2 ${paymentAmountType === 'full' ? "bg-brand text-white border-brand shadow-lg shadow-brand/20" : "bg-white text-gray-500 border-gray-100"}`}
                                        >
                                          Full Amount
                                        </button>
                                     </div>
                                     
                                     <div className="space-y-3">
                                        <div className="flex justify-between items-center px-1">
                                           <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Amount to Pay Now</p>
                                           <Price amount={amountToPayNow} className="text-brand !opacity-100 text-sm" />
                                        </div>
                                                                                 <input 
                                           required 
                                           type="tel" 
                                           value={checkoutDetails.senderNumber}
                                           onChange={(e) => setCheckoutDetails({...checkoutDetails, senderNumber: e.target.value})}
                                           className="w-full bg-white border border-gray-100 rounded-xl p-3.5 text-xs font-bold outline-none focus:ring-2 focus:ring-brand shadow-sm" 
                                           placeholder="Sender bKash Number" 
                                         />
                                                                                 <input 
                                           required 
                                           type="text" 
                                           value={checkoutDetails.transactionId}
                                           onChange={(e) => setCheckoutDetails({...checkoutDetails, transactionId: e.target.value})}
                                           className="w-full bg-white border border-gray-100 rounded-xl p-3.5 text-xs font-bold outline-none focus:ring-2 focus:ring-brand shadow-sm" 
                                           placeholder="Transaction ID" 
                                         />
                                     </div>
                                  </div>
                                </motion.div>
                              )}
                           </div>
                        </form>
                     </div>

                     {/* Right: Order Summary */}
                     <div className="bg-gray-50 rounded-[2rem] p-6 sm:p-8 space-y-8 h-fit lg:sticky lg:top-0">
                        <div>
                           <h3 className="text-xl font-black italic uppercase tracking-tighter mb-4">Summary</h3>
                           <div className="space-y-4 max-h-48 overflow-y-auto no-scrollbar pr-2">
                              {cart.map(item => (
                                <div key={item.id} className="flex items-center gap-3">
                                  <div className="w-12 h-12 bg-white rounded-xl overflow-hidden border border-gray-100 flex-shrink-0">
                                    <img src={item.image} className="w-full h-full object-cover" alt="" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold truncate">{item.name}</p>
                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Qty: {item.quantity}</p>
                                  </div>
                                  <Price amount={item.price * item.quantity} className="text-sm" />
                                </div>
                              ))}
                           </div>
                        </div>

                        {/* Promo Code Section */}
                        <div className="space-y-3">
                           <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">Promo Code</label>
                           <div className="flex gap-2">
                              <input 
                                value={promoInput}
                                onChange={(e) => setPromoInput(e.target.value)}
                                className="w-full min-w-0 bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-brand outline-none" 
                                placeholder="Enter Promo Code" 
                              />
                              <button 
                                type="button"
                                onClick={handleApplyPromo}
                                className="bg-gray-900 text-white px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-brand transition-colors whitespace-nowrap"
                              >
                                Apply
                              </button>
                           </div>
                           {appliedPromo && (
                             <p className="text-[10px] font-black text-green-600 uppercase tracking-widest">
                               Applied: {appliedPromo.code} (-{appliedPromo.discount}%)
                             </p>
                           )}
                        </div>

                        <div className="space-y-4 pt-6 border-t border-gray-200">
                           <div className="flex justify-between text-xs font-bold text-gray-500 uppercase tracking-widest">
                              <span>Subtotal</span>
                              <Price amount={cartTotal} />
                           </div>
                           <div className="flex justify-between text-xs font-bold text-gray-500 uppercase tracking-widest">
                              <span>Shipping</span>
                              <Price amount={shippingCharge} />
                           </div>
                           {discountAmount > 0 && (
                             <div className="flex justify-between text-xs font-bold text-green-600 uppercase tracking-widest">
                                <span>Discount</span>
                                <span>- <Price amount={discountAmount} /></span>
                             </div>
                           )}
                           <div className="h-px bg-gray-200 w-full" />
                           <div className="flex justify-between items-center pt-2">
                              <div>
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Final Total</p>
                                <Price amount={totalWithShipping} className="text-2xl text-brand" />
                              </div>
                           </div>
                        </div>

                        <button 
                          form="checkout-form"
                          type="submit"
                          className="w-full bg-gray-900 hover:bg-brand text-white py-4 rounded-xl font-bold shadow-xl shadow-gray-200 transition-all flex items-center justify-center gap-3 active:scale-95 text-xs uppercase tracking-widest"
                        >
                          Confirm & Pay
                        </button>

                        <p className="text-center text-[10px] text-gray-400 font-bold uppercase leading-relaxed">
                          Secure checkout powered by bKash. <br/> By clicking you agree to our Terms.
                        </p>
                     </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isAdminPanelOpen && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAdminPanelOpen(false)}
              className="absolute inset-0 bg-gray-950/80 backdrop-blur-xl"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative bg-white w-full max-w-5xl h-[85vh] rounded-3xl sm:rounded-[3rem] overflow-hidden shadow-2xl flex flex-col sm:flex-row"
            >
               <button
                 type="button"
                 onClick={() => setIsAdminPanelOpen(false)}
                 aria-label="Close admin panel"
                 className="absolute top-4 right-4 z-20 p-2 bg-white/90 hover:bg-gray-100 border border-gray-200 rounded-full text-gray-600 hover:text-gray-900 shadow-sm transition-colors"
               >
                 <X className="w-4 h-4" />
               </button>
               {/* Admin Sidebar */}
               <div className="w-full sm:w-64 bg-gray-50 border-b sm:border-b-0 sm:border-r border-gray-100 p-5 sm:p-8 flex flex-col justify-between shrink-0">
                  <div>
                    <div className="flex items-center gap-3 mb-10">
                       <ShieldCheck className="w-8 h-8 text-brand" />
                       <h2 className="text-xl font-black italic uppercase tracking-tighter">Admin Panel</h2>
                    </div>
                    
                    <div className="space-y-4">
                       <button 
                        onClick={() => setAdminTab('inventory')}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${adminTab === 'inventory' ? 'bg-white shadow-sm text-brand' : 'text-gray-400 hover:text-gray-600'}`}
                       >
                          <Grid className="w-4 h-4" /> Inventory
                       </button>
                       <button 
                        onClick={() => setAdminTab('orders')}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${adminTab === 'orders' ? 'bg-white shadow-sm text-brand' : 'text-gray-400 hover:text-gray-600'}`}
                       >
                          <ShoppingBag className="w-4 h-4" /> Orders
                          {adminOrders.length > 0 && <span className="ml-auto bg-brand text-white text-[8px] px-1.5 py-0.5 rounded-full">{adminOrders.length}</span>}
                       </button>

                       <button 
                        onClick={() => setAdminTab('categories')}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${adminTab === 'categories' ? 'bg-white shadow-sm text-brand' : 'text-gray-400 hover:text-gray-600'}`}
                       >
                          <Database className="w-4 h-4" /> Categories
                       </button>
                    </div>
                  </div>

                  <div className="pt-8 border-t border-gray-200">
                    {user ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={userProfile?.photoURL || user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(userProfile?.displayName || user.user_metadata?.full_name || user.email || 'Admin')}`}
                            alt=""
                            className="w-8 h-8 rounded-full border border-gray-200 object-cover bg-white shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-[10px] font-black text-gray-900 truncate uppercase tracking-widest">{userProfile?.displayName || user.user_metadata?.full_name || user.displayName || 'Admin'}</p>
                            <p className="text-[8px] font-bold text-gray-400 truncate">{user.email}</p>
                          </div>
                        </div>
                        <button 
                          onClick={handleSignOut}
                          className="flex items-center gap-2 text-[10px] font-black text-red-500 uppercase tracking-widest hover:underline"
                        >
                          <LogOut className="w-3 h-3" /> Logout
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={handleAdminAuth}
                        className="w-full bg-brand text-white py-3 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-brand/20 active:scale-95 transition-all"
                      >
                        Login as Admin
                      </button>
                    )}
                  </div>
               </div>

               {/* Admin Content Area */}
               <div className="flex-1 p-8 sm:p-12 overflow-y-auto no-scrollbar">
                  {!isAdmin ? (
                    <div className="h-full flex flex-col items-center justify-center text-center space-y-6">
                       <div className="w-20 h-20 bg-red-50 text-red-500 rounded-full flex items-center justify-center">
                          <ShieldCheck className="w-10 h-10" />
                       </div>
                       <div>
                          <h3 className="text-2xl font-black italic uppercase tracking-tighter mb-2">Restricted Access</h3>
                          <p className="text-gray-400 text-sm max-w-xs mx-auto">Please login with an authorized admin account to manage the store content.</p>
                       </div>
                       {products.length === 0 && (
                          <div className="pt-10 space-y-4">
                             <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Developer Shortcut</p>
                             <button 
                              onClick={seedProducts}
                              className="bg-gray-100 text-gray-900 px-6 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-gray-200 transition-colors mx-auto"
                             >
                                <Database className="w-3 h-3" /> Seed Initial Products
                             </button>
                          </div>
                       )}
                    </div>
                  ) : adminTab === 'inventory' ? (
                    <div className="space-y-8">
                       <div className="flex flex-wrap justify-between items-center gap-3 py-4">
                          <div>
                             <h3 className="text-3xl font-black italic uppercase tracking-tighter">Inventory</h3>
                             <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">{products.length} Products Available</p>
                          </div>
                          <div className="flex items-center gap-2">
                            {products.some(p => p.image?.startsWith('data:')) && (
                              <button
                                type="button"
                                disabled={!!migrationStatus}
                                onClick={handleMigrateImagesToStorage}
                                className="bg-brand/10 text-brand border border-brand/20 px-4 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-brand hover:text-white transition-all disabled:opacity-60"
                              >
                                <Upload className="w-3 h-3" /> {migrationStatus || "Move Images to Storage"}
                              </button>
                            )}
                            <button 
                              onClick={() => {
                                setIsAddingProduct(true);
                                setEditingProduct(null);
                                setProductForm({ name: "", price: 0, mainCategory: "Featured", category: "Single Cards", description: "", image: "", inStock: true, stock: 0 });
                              }}
                              className="bg-gray-900 text-white px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shadow-xl shadow-gray-200 hover:bg-brand transition-all"
                            >
                              <Plus className="w-3 h-3" /> New Item
                            </button>
                          </div>
                       </div>

                       {isAddingProduct || editingProduct ? (
                         <motion.form 
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          onSubmit={handleSaveProduct} 
                          className="bg-gray-50 p-8 rounded-[2rem] border border-gray-100 space-y-6"
                         >
                            <div className="flex justify-between items-center">
                               <h4 className="text-sm font-black uppercase tracking-widest text-brand">{editingProduct ? 'Edit Item' : 'New Item Details'}</h4>
                               <button 
                                onClick={() => { setIsAddingProduct(false); setEditingProduct(null); }}
                                className="text-gray-400 hover:text-gray-900 p-2"
                               >
                                 <X className="w-4 h-4" />
                               </button>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                               <div className="space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Product Name</label>
                                  <input 
                                    required 
                                    type="text" 
                                    value={productForm.name}
                                    onChange={e => setProductForm({...productForm, name: e.target.value})}
                                    className="w-full bg-white border border-gray-100 rounded-xl p-3 text-xs font-bold outline-none focus:ring-2 focus:ring-brand" 
                                  />
                               </div>
                               <div className="space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Price (BDT)</label>
                                  <input 
                                    required 
                                    type="number" 
                                    value={productForm.price}
                                    onChange={e => setProductForm({...productForm, price: Number(e.target.value)})}
                                    className="w-full bg-white border border-gray-100 rounded-xl p-3 text-xs font-bold outline-none focus:ring-2 focus:ring-brand" 
                                  />
                               </div>
                               <div className="space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Inventory Stock (Pieces)</label>
                                  <input 
                                    required 
                                    type="number" 
                                    value={productForm.stock}
                                    onChange={e => setProductForm({...productForm, stock: Number(e.target.value)})}
                                    className="w-full bg-white border border-gray-100 rounded-xl p-3 text-xs font-bold outline-none focus:ring-2 focus:ring-brand" 
                                  />
                               </div>
                               <div className="md:col-span-2 space-y-6 pt-4 border-t border-gray-50">
                                     {/* Main Category Selection */}
                                     <div className="space-y-4">
                                        <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Main Category (Banner)</label>
                                        <div className="flex flex-wrap gap-2">
                                          {(featuredCategories.length > 0 ? featuredCategories : [
                                            { id: 'fc-1', name: "Single Cards" },
                                            { id: 'fc-2', name: "Packs & Boxes" },
                                            { id: 'fc-3', name: "Accessories" }
                                          ]).map(fc => (
                                            <button
                                              key={`sel-main-${fc.id}`}
                                              type="button"
                                              onClick={() => setProductForm({...productForm, mainCategory: fc.name, category: ""})}
                                              className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all border ${productForm.mainCategory === fc.name ? 'bg-brand text-white border-brand' : 'bg-white text-gray-400 border-gray-100 hover:border-gray-200'}`}
                                            >
                                              {fc.name}
                                            </button>
                                          ))}
                                        </div>
                                     </div>

                                     <div className="space-y-4">
                                        <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Sub Category</label>
                                        <div className="flex flex-wrap gap-2">
                                            {(() => {
                                               const categoriesList = featuredCategories.length > 0 ? featuredCategories : [
                                                 { id: 'fc-1', name: "Single Cards" },
                                                 { id: 'fc-2', name: "Packs & Boxes" },
                                                 { id: 'fc-3', name: "Accessories" }
                                               ];
                                               const currentFeatured = categoriesList.find(fc => fc.name === productForm.mainCategory);
                                               return (productForm.mainCategory && currentFeatured
                                                  ? managedCategories.filter(c => c.parentId === currentFeatured.id)
                                                  : managedCategories
                                               ).map((cat, cIdx) => (
                                                 <button
                                                   key={`admin-cat-btn-${cat.name || cat}-${cIdx}`}
                                                   type="button"
                                                   onClick={() => setProductForm({...productForm, category: cat.name || cat})}
                                                   className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all border ${productForm.category === (cat.name || cat) ? 'bg-brand text-white border-brand' : 'bg-white text-gray-400 border-gray-100 hover:border-gray-200'}`}
                                                 >
                                                   {cat.name || cat}
                                                 </button>
                                               ));
                                            })()}
                                           {managedCategories.length === 0 && (
                                             <p className="text-[10px] text-gray-400 italic">Please add categories in the Categories tab first.</p>
                                           )}
                                        </div>
                                     </div>
                               </div>
                              <div className="md:col-span-2 space-y-2">
                                 <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Product Image</label>
                                 <div className="flex gap-6 items-center">
                                    <label className="relative w-24 h-32 bg-white border-2 border-dashed border-gray-200 rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center cursor-pointer group hover:border-brand transition-all">
                                       {productForm.image ? (
                                         <div className="relative w-full h-full p-1">
                                            <img src={productForm.image} className="w-full h-full object-contain" alt="Preview" />
                                            <div className="absolute inset-0 bg-gray-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                               <Upload className="w-6 h-6 text-white" />
                                            </div>
                                         </div>
                                       ) : (
                                         <div className="flex flex-col items-center gap-2">
                                            <ImageIcon className="w-6 h-6 text-gray-300" />
                                            <span className="text-[8px] font-black text-gray-400 uppercase tracking-widest">Upload</span>
                                         </div>
                                       )}
                                       <input 
                                         type="file" 
                                         accept="image/*"
                                         className="hidden" 
                                         onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                               compressImage(file, 800)
                                                 .then((b64) => setProductForm({...productForm, image: b64}))
                                                 .catch(err => console.error("Image compression failed", err));
                                            }
                                         }}
                                       />
                                    </label>
                                    
                                    <div className="flex-1 space-y-3">
                                       <div className="space-y-1">
                                          <label className="text-[8px] font-bold text-gray-400 uppercase">Or Paste URL</label>
                                          <input 
                                            type="text" 
                                            placeholder="https://..."
                                            value={productForm.image}
                                            onChange={e => setProductForm({...productForm, image: e.target.value})}
                                            className="w-full bg-white border border-gray-100 rounded-xl p-3 text-xs font-bold outline-none focus:ring-2 focus:ring-brand" 
                                          />
                                       </div>
                                       <p className="text-[8px] font-bold text-gray-400 uppercase leading-tight italic">
                                          * Pro Tip: Click the box to upload from your device.
                                       </p>
                                    </div>
                                 </div>
                              </div>
                               <div className="md:col-span-2 space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Description</label>
                                  <textarea 
                                    required 
                                    value={productForm.description}
                                    onChange={e => setProductForm({...productForm, description: e.target.value})}
                                    className="w-full bg-white border border-gray-100 rounded-xl p-3 text-xs font-bold outline-none focus:ring-2 focus:ring-brand h-24 resize-none" 
                                  />
                               </div>
                               <div className="flex items-center gap-3">
                                  <input 
                                    type="checkbox" 
                                    checked={productForm.inStock}
                                    onChange={e => setProductForm({...productForm, inStock: e.target.checked})}
                                    className="w-5 h-5 accent-brand" 
                                  />
                                  <label className="text-xs font-bold text-gray-600">Mark as In Stock</label>
                               </div>
                            </div>
                            
                            <div className="flex gap-4">
                               <button 
                                type="submit"
                                className="flex-1 bg-brand text-white py-4 rounded-xl text-xs font-black uppercase tracking-widest shadow-xl shadow-brand/20"
                               >
                                 Save Item
                               </button>
                               <button 
                                type="button"
                                onClick={() => { setIsAddingProduct(false); setEditingProduct(null); }}
                                className="flex-1 bg-gray-200 text-gray-600 py-4 rounded-xl text-xs font-black uppercase tracking-widest"
                               >
                                 Cancel
                               </button>
                            </div>
                         </motion.form>
                       ) : (
                         <div className="space-y-3">
                            {products.length > 0 && (
                              <div className="relative">
                                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                                <input
                                  type="text"
                                  value={adminInventorySearch}
                                  onChange={(e) => setAdminInventorySearch(e.target.value)}
                                  placeholder="Search inventory by name or category..."
                                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2.5 pl-10 pr-9 text-xs font-medium outline-none focus:bg-white focus:border-brand/40 focus:ring-2 focus:ring-brand/15 transition-all"
                                />
                                {adminInventorySearch && (
                                  <button
                                    type="button"
                                    onClick={() => setAdminInventorySearch('')}
                                    aria-label="Clear inventory search"
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200/70"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                            {products.length === 0 ? (
                               <div className="text-center py-20 bg-gray-50 rounded-3xl border-2 border-dashed border-gray-100">
                                  <p className="text-gray-400 text-xs font-bold uppercase tracking-widest italic">No products in database. Please seed or add manually.</p>
                               </div>
                            ) : filteredAdminProducts.length === 0 ? (
                               <div className="text-center py-12 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                                  <p className="text-gray-500 text-xs font-medium">No products match "{adminInventorySearch}".</p>
                               </div>
                            ) : filteredAdminProducts.map(p => (
                              <div key={p.id} className="flex items-center gap-3 sm:gap-4 bg-gray-50/70 p-3 sm:p-4 rounded-2xl border border-gray-100 group transition-all hover:bg-white hover:shadow-md">
                                 <div className="w-12 h-14 bg-gray-100 rounded-xl overflow-hidden border border-gray-200/70 flex-shrink-0">
                                    {p.image ? (
                                      <img src={p.image} loading="lazy" decoding="async" className="w-full h-full object-cover" alt={p.name} />
                                    ) : (
                                      <div className="w-full h-full animate-pulse bg-gray-200/70" />
                                    )}
                                 </div>
                                 <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                       <h5 className="text-sm font-bold text-gray-900 truncate max-w-full">{p.name}</h5>
                                       {p.inStock && (p.stock ?? 0) > 0 ? (
                                         <span className="px-1.5 py-0.5 bg-green-50 text-green-600 text-[9px] font-bold uppercase border border-green-100 rounded">Live</span>
                                       ) : (
                                         <span className="px-1.5 py-0.5 bg-red-50 text-red-500 text-[9px] font-bold uppercase border border-red-100 rounded">Out</span>
                                       )}
                                       {p.stock !== undefined && (
                                         <span className="px-1.5 py-0.5 bg-white text-gray-500 text-[9px] font-bold uppercase border border-gray-200 rounded">{p.stock} pcs</span>
                                       )}
                                    </div>
                                    <p className="text-[11px] font-medium text-gray-400 mt-0.5 truncate">{p.category || p.mainCategory || 'Uncategorized'} &bull; <Price amount={p.price} className="text-gray-700" /></p>
                                 </div>
                                 <div className="flex gap-1.5 sm:gap-2 shrink-0">
                                    <button 
                                      type="button"
                                      title="Edit product"
                                      aria-label={`Edit ${p.name}`}
                                      onClick={() => {
                                        setIsAddingProduct(true);
                                        setEditingProduct(p);
                                        setProductForm({
                                          name: p.name,
                                          price: p.price,
                                          mainCategory: (p as any).main_category || p.mainCategory || "",
                                          category: p.category || "",
                                          description: p.description,
                                          image: p.image,
                                          inStock: p.inStock,
                                          stock: p.stock || 0
                                        });
                                      }}
                                      className="p-2 sm:p-2.5 bg-white shadow-sm border border-gray-200 rounded-xl text-gray-500 hover:text-brand hover:border-brand/30 transition-colors"
                                    >
                                       <Edit2 className="w-4 h-4" />
                                    </button>
                                    <button 
                                      type="button"
                                      onClick={() => toggleProductStock(p.id, !!(p.inStock && (p.stock ?? 0) > 0))}
                                       className={`p-2 sm:p-2.5 bg-white shadow-sm border border-gray-200 rounded-xl transition-colors ${!(p.inStock && (p.stock ?? 0) > 0) ? 'text-red-500 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'}`}
                                       title={!(p.inStock && (p.stock ?? 0) > 0) ? "Set as In Stock (10 pcs)" : "Set as Out of Stock"}
                                       aria-label={`Toggle stock for ${p.name}`}
                                     >
                                        <Package className="w-4 h-4" />
                                     </button>
                                     <button 
                                       type="button"
                                       title="Delete product"
                                       aria-label={`Delete ${p.name}`}
                                       onClick={() => handleDeleteProduct(p.id, p.name)}
                                       className="p-2 sm:p-2.5 bg-white shadow-sm border border-gray-200 rounded-xl text-gray-500 hover:text-red-500 hover:border-red-200 transition-colors"
                                    >
                                       <Trash2 className="w-4 h-4" />
                                    </button>
                                 </div>
                              </div>
                            ))}
                         </div>
                       )}
                    </div>
                  ) : adminTab === 'categories' ? (
                    <div className="space-y-8">
                       <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-xl font-black italic uppercase tracking-tighter text-brand">Categories & Banners</h3>
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Manage store categories and featured billboards</p>
                          </div>
                       </div>

                       <div className="flex items-center justify-between mb-6">
                             <h3 className="text-xl font-black italic uppercase tracking-tighter text-brand">Featured Banners (Upper Bar)</h3>
                             {!editingFeaturedCategory && (
                               <button 
                                 onClick={() => {
                                  setEditingFeaturedCategory({ id: 'new', name: '', img: '', count: '' });
                                  setFeaturedCategoryForm({ name: '', img: '', count: '' });
                                }}
                                className="bg-gray-900 text-white px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2"
                              >
                                <Plus className="w-3 h-3" /> New Banner
                              </button>
                            )}
                          </div>
                          
                          {editingFeaturedCategory ? (
                            <motion.div 
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="bg-brand/5 p-8 rounded-[2.5rem] border border-brand/10 mb-8"
                            >
                              <div className="flex items-center justify-between mb-6">
                                <h4 className="text-xs font-black uppercase tracking-widest text-brand">
                                  {editingFeaturedCategory.id === 'new' ? 'Adding New Banner' : `Editing: ${editingFeaturedCategory.name}`}
                                </h4>
                                <button onClick={() => setEditingFeaturedCategory(null)} className="text-gray-400 hover:text-gray-600">
                                  <X className="w-5 h-5" />
                                </button>
                              </div>
                              <form 
                                onSubmit={editingFeaturedCategory.id === 'new' ? handleCreateFeaturedCategory : handleUpdateFeaturedCategory} 
                                className="grid grid-cols-1 md:grid-cols-3 gap-6"
                              >
                                <div className="space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Category Name</label>
                                  <input 
                                    required
                                    className="w-full bg-white border border-gray-200 rounded-xl px-4 py-3 text-xs font-bold"
                                    placeholder="e.g. Rare Singles"
                                    value={featuredCategoryForm.name}
                                    onChange={e => setFeaturedCategoryForm({...featuredCategoryForm, name: e.target.value})}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Subtitle (e.g. 1,200+ Items)</label>
                                  <input 
                                    required
                                    className="w-full bg-white border border-gray-200 rounded-xl px-4 py-3 text-xs font-bold"
                                    placeholder="e.g. 500+ Items"
                                    value={featuredCategoryForm.count}
                                    onChange={e => setFeaturedCategoryForm({...featuredCategoryForm, count: e.target.value})}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Banner Image</label>
                                  <div className="flex gap-4 items-start">
                                    <div className="w-20 h-20 rounded-xl bg-white border border-gray-200 overflow-hidden flex-shrink-0">
                                      {featuredCategoryForm.img ? (
                                        <img src={featuredCategoryForm.img} className="w-full h-full object-cover" alt="Preview" />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-gray-300">
                                          <ImageIcon className="w-6 h-6" />
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex-1 space-y-2">
                                      <input 
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => {
                                          const file = e.target.files?.[0];
                                          if (file) {
                                            compressImage(file, 800)
                                              .then((b64) => setFeaturedCategoryForm({...featuredCategoryForm, img: b64}))
                                              .catch(err => console.error("Image compression failed", err));
                                          }
                                        }}
                                        className="hidden"
                                        id="banner-upload-new"
                                      />
                                      <label 
                                        htmlFor="banner-upload-new"
                                        className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-[9px] font-black uppercase tracking-widest cursor-pointer hover:bg-gray-50 transition-all shadow-sm"
                                      >
                                        <Upload className="w-3 h-3" /> Select Photo
                                      </label>
                                      <input 
                                        className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2 text-[8px] font-bold text-gray-400"
                                        placeholder="Or paste URL here..."
                                        value={featuredCategoryForm.img}
                                        onChange={e => setFeaturedCategoryForm({...featuredCategoryForm, img: e.target.value})}
                                      />
                                    </div>
                                  </div>
                                </div>
                                <div className="md:col-span-3">
                                  <button type="submit" className="w-full bg-brand text-white py-4 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-brand/20 hover:scale-[1.02] transition-all">
                                    {editingFeaturedCategory.id === 'new' ? 'Add Banner' : 'Save Changes'}
                                  </button>
                                </div>
                              </form>
                            </motion.div>
                          ) : null}
 
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                            {featuredCategories.map(sub => (
                              <div key={sub.id} className="bg-white border border-gray-100 rounded-[2rem] overflow-hidden shadow-sm group relative">
                                <div className="h-32 bg-gray-100 relative">
                                  <img src={sub.img} className="w-full h-full object-cover" alt={sub.name} />
                                  <div className="absolute inset-0 bg-black/20" />
                                  <button 
                                     type="button"
                                     onClick={(e) => {
                                       e.preventDefault();
                                       e.stopPropagation();
                                       handleDeleteFeaturedCategory(sub.id, sub.name);
                                     }}
                                     className="absolute top-4 right-4 p-2 bg-white/20 backdrop-blur-md text-white rounded-full hover:bg-red-500 transition-all opacity-0 group-hover:opacity-100"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                <div className="p-6 text-center">
                                  <span className="text-[8px] font-black uppercase tracking-widest text-brand mb-1">{sub.count}</span>
                                  <h4 className="text-sm font-black italic uppercase tracking-tighter mb-4 truncate">{sub.name}</h4>
                                  <button 
                                    onClick={() => {
                                      setEditingFeaturedCategory(sub);
                                      setFeaturedCategoryForm({ name: sub.name, img: sub.img, count: sub.count });
                                    }}
                                    className="w-full py-3 bg-gray-50 border border-gray-100 rounded-xl text-[9px] font-black uppercase tracking-widest group-hover:bg-brand group-hover:text-white transition-all flex items-center justify-center gap-2"
                                  >
                                    <Edit2 className="w-3 h-3" /> Edit Banner
                                  </button>
                                </div>
                              </div>
                            ))}
                            {featuredCategories.length === 0 && (
                              <button 
                                onClick={async () => {
                                  if (!isAdmin) {
                                    addToast("Unauthorized", "error");
                                    return;
                                  }
                                  const defaults = [
                                    { name: "Single Cards", img: "https://images.unsplash.com/photo-1613771404721-1f92d799e49f?auto=format&fit=crop&q=80&w=800", count: "1,200+ Rare Items", order: 1 },
                                    { name: "Packs & Boxes", img: "https://images.unsplash.com/photo-1628155930542-3c7a64e2c833?auto=format&fit=crop&q=80&w=800", count: "50+ Current Sets", order: 2 },
                                    { name: "Accessories", img: "https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?auto=format&fit=crop&q=80&w=800", count: "Premium Protection", order: 3 }
                                  ];
                                  for (const d of defaults) {
                                    await supabase.from('featured_categories').insert([{ ...d, created_at: new Date().toISOString() }]);
                                  }
                                  addToast("Banners initialized!", "success");
                                }}
                                className="col-span-full py-12 bg-brand/5 border-2 border-dashed border-brand/20 rounded-[3rem] text-brand text-[10px] font-black uppercase tracking-widest hover:bg-brand/10 transition-all"
                              >
                                Initialize Banners for Editing
                              </button>
                            )}
                          </div>
                    </div>
                  ) : (
                    <div className="space-y-8">
                       <div className="flex flex-col md:flex-row justify-between items-start md:items-center py-4 border-b border-gray-100 pb-8 gap-4">
                          <div>
                             <h3 className="text-3xl font-black italic uppercase tracking-tighter">Recent Orders</h3>
                             <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">Total {adminOrders.length} payments received</p>
                          </div>
                          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2 w-full md:w-auto">
                             {['All', 'Placed', 'Awaiting Payment Confirmation', 'Processing', 'Approved', 'Partially Shipped', 'Shipped', 'On Hold', 'Delivered', 'Cancelled'].map((status) => (
                               <button
                                 key={status}
                                 onClick={() => setAdminOrderFilter(status)}
                                 className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all border whitespace-nowrap ${adminOrderFilter === status ? 'bg-brand text-white border-brand shadow-lg shadow-brand/20' : 'bg-white text-gray-400 border-gray-100 hover:border-gray-200'}`}
                               >
                                 {status}
                               </button>
                             ))}
                          </div>
                       </div>

                       <div className="grid grid-cols-1 gap-6">
                          {adminOrdersLoading ? (
                            Array.from({ length: 3 }).map((_, i) => (
                              <div key={i} className="bg-gray-50 border border-gray-100 rounded-3xl p-6 space-y-4 animate-pulse">
                                <div className="flex justify-between">
                                  <div className="h-5 w-28 bg-gray-200 rounded-full" />
                                  <div className="h-5 w-16 bg-gray-200 rounded" />
                                </div>
                                <div className="h-4 w-2/3 bg-gray-200 rounded" />
                                <div className="h-10 w-full bg-gray-100 rounded-xl" />
                              </div>
                            ))
                          ) : filteredAdminOrders.length === 0 ? (
                            <div className="text-center py-20 bg-gray-50 rounded-3xl border-2 border-dashed border-gray-100 flex flex-col items-center justify-center">
                               <HistoryIcon className="w-12 h-12 text-gray-200 mb-4" />
                               <p className="text-gray-400 text-xs font-bold uppercase tracking-widest italic">No {adminOrderFilter !== 'All' ? adminOrderFilter.toLowerCase() : ''} orders found.</p>
                            </div>
                          ) : (
                            filteredAdminOrders.map((order: any) => (
                              <div key={order.id} className="bg-white border border-gray-100 rounded-[2.5rem] p-6 sm:p-8 hover:shadow-xl hover:shadow-gray-200/50 transition-all space-y-6">
                                 <div className="flex flex-col md:flex-row gap-8 items-start md:items-center">
                                    <div className="flex-1 min-w-0">
                                       <div className="flex items-center gap-3 mb-2">
                                          <span className="px-3 py-1 bg-gray-900 text-white text-[10px] font-black uppercase tracking-widest rounded-full">{order.id}</span>
                                          <span className="text-[10px] font-bold text-gray-400">{order.date}</span>
                                          <span className={`px-2 py-1 rounded text-[8px] font-black uppercase tracking-widest ${
                                            order.status === 'Delivered' ? 'bg-green-50 text-green-600' : 
                                            order.status === 'Cancelled' ? 'bg-red-50 text-red-500' : 
                                            order.status === 'Approved' ? 'bg-blue-50 text-brand' : 
                                            order.status === 'Awaiting Payment Confirmation' ? 'bg-purple-50 text-purple-600' :
                                            order.status === 'Processing' ? 'bg-indigo-50 text-indigo-600' :
                                            order.status === 'Partially Shipped' ? 'bg-teal-50 text-teal-600' :
                                            order.status === 'On Hold' ? 'bg-orange-100 text-orange-600' :
                                            'bg-yellow-50 text-yellow-600'
                                          }`}>
                                             {order.status}
                                          </span>
                                       </div>
                                       <div className="flex items-center gap-3 flex-wrap">
                                          {order.items.map((item: any, i: number) => (
                                            <div key={i} className="flex items-center gap-2 bg-gray-50 px-2 py-1 rounded-lg border border-gray-100">
                                               <img src={item.image} className="w-4 h-4 object-cover rounded" alt="" />
                                               <span className="text-[10px] font-bold text-gray-600">{item.quantity}x {item.name}</span>
                                            </div>
                                          ))}
                                       </div>
                                    </div>
                                    <div className="flex flex-col items-end gap-2 text-right">
                                       <Price amount={order.total} className="text-xl text-gray-900" />
                                       <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{order.courier}</p>
                                    </div>
                                 </div>

                                 {/* Customer & Payment Details */}
                                 {order.customer && (
                                   <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-gray-50">
                                      <div className="space-y-1">
                                         <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Customer</p>
                                         <p className="text-xs font-bold text-gray-900">{order.customer.fullName}</p>
                                         <p className="text-[10px] font-bold text-gray-500">{order.customer.phone}</p>
                                      </div>
                                      <div className="space-y-1">
                                         <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Address</p>
                                         <p className="text-[10px] font-bold text-gray-600 leading-relaxed">{order.customer.address}, {order.customer.district}</p>
                                      </div>
                                      <div className="space-y-1">
                                         <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Payment ({order.paymentAmountType})</p>
                                         {order.paymentMethod === 'bkash' ? (
                                           <div className="flex flex-col gap-1">
                                              <p className="text-[10px] font-bold text-brand uppercase tracking-tighter">TRX: {order.customer.transactionId || 'N/A'}</p>
                                              <p className="text-[10px] font-bold text-gray-500">From: {order.customer.senderNumber || 'N/A'}</p>
                                           </div>
                                         ) : (
                                           <p className="text-[10px] font-bold text-gray-500 uppercase">Cash on Delivery</p>
                                         )}
                                      </div>
                                   </div>
                                 )}

                                 <div className="pt-6 border-t border-gray-100 flex flex-col gap-6">
                                     {/* Courier Selector */}
                                     {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                                       <div className="space-y-3">
                                          <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Assign Courier (Bangladesh)</p>
                                          <div className="flex flex-wrap gap-2">
                                             {['Pathao', 'Steadfast', 'RedX', 'PaperFly', 'Sundarban', 'SA Paribahan'].map((c) => (
                                               <button
                                                 key={c}
                                                 onClick={() => handleUpdateOrderStatus(order.id, order.status, c)}
                                                 className={`px-3 py-1.5 rounded-lg text-[8px] font-black uppercase tracking-widest transition-all border ${order.courier === c ? 'bg-brand text-white border-brand shadow-md scale-105' : 'bg-gray-50 text-gray-400 border-gray-100 hover:border-gray-200'}`}
                                               >
                                                 {c}
                                               </button>
                                             ))}
                                          </div>
                                       </div>
                                     )}

                                     <div className="flex flex-wrap gap-2">
                                        <button 
                                          onClick={() => {
                                            navigator.clipboard.writeText(order.id);
                                            addToast(`Order ID ${order.id} copied to clipboard!`, 'info');
                                          }}
                                          className="bg-gray-100 text-gray-600 px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-gray-200 transition-colors flex items-center gap-2"
                                        >
                                           <Package className="w-3 h-3" /> Copy ID
                                        </button>
                                        
                                        <select
                                          value={order.status}
                                          onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                                          className="bg-white border border-gray-200 text-gray-700 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest outline-none focus:ring-2 focus:ring-brand focus:border-brand"
                                        >
                                          {['Placed', 'Awaiting Payment Confirmation', 'Processing', 'Approved', 'Partially Shipped', 'Shipped', 'On Hold', 'Delivered', 'Cancelled'].map((statusOption) => (
                                            <option key={statusOption} value={statusOption}>
                                              {statusOption}
                                            </option>
                                          ))}
                                        </select>
                                     </div>
                                  </div>
                              </div>
                            ))
                          )}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Order Tracking Result Modal --- */}
      <AnimatePresence>
        {trackingResult && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setTrackingResult(null)}
              className="absolute inset-0 bg-gray-950/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative bg-white w-full max-w-lg rounded-[3rem] shadow-2xl overflow-hidden"
            >
              <button 
                onClick={() => setTrackingResult(null)}
                className="absolute top-6 right-6 p-2 bg-gray-50 rounded-xl hover:bg-red-50 hover:text-red-500 transition-all z-10"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="p-8 sm:p-12">
                <div className="text-center mb-10">
                  <div className="w-16 h-16 bg-brand/10 text-brand rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Package className="w-8 h-8" />
                  </div>
                  <h2 className="text-3xl font-black italic uppercase tracking-tighter text-gray-900">Order Tracked</h2>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">Real-time status from the Vault</p>
                </div>

                <div className="space-y-6">
                  {/* Status Card */}
                  <div className="bg-gray-50 p-6 rounded-[2rem] border border-gray-100 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Current Phase</p>
                        <h4 className={`text-xl font-black italic uppercase tracking-tighter ${
                          trackingResult.status === 'Delivered' ? 'text-green-600' : 
                          trackingResult.status === 'Cancelled' ? 'text-red-500' : 
                          trackingResult.status === 'Awaiting Payment Confirmation' ? 'text-purple-600' :
                          trackingResult.status === 'Processing' ? 'text-indigo-600' :
                          trackingResult.status === 'Partially Shipped' ? 'text-teal-600' :
                          trackingResult.status === 'On Hold' ? 'text-orange-600' :
                          'text-brand'
                        }`}>
                          {trackingResult.status}
                        </h4>
                      </div>
                      <div className="text-right">
                        <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Receipt ID</p>
                        <p className="text-sm font-black text-gray-900 tracking-tight">{trackingResult.id}</p>
                      </div>
                    </div>
                    
                    {trackingResult.courier && (
                      <div className="pt-4 border-t border-gray-200 flex items-center gap-3">
                        <div className="w-8 h-8 bg-brand/5 text-brand rounded-lg flex items-center justify-center">
                          <Truck className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1">Carrier Assigned</p>
                          <p className="text-[11px] font-black italic uppercase text-gray-700">{trackingResult.courier}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Status Timeline */}
                  {trackingResult.steps && (
                    <div className="space-y-4">
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Journey Log</p>
                      <div className="space-y-4 relative ml-3">
                        <div className="absolute left-[11px] top-2 bottom-2 w-0.5 bg-gray-100" />
                        {trackingResult.steps.map((step: any, idx: number) => (
                          <div key={idx} className="relative flex items-start gap-4">
                            <div className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-[8px] font-black border-2 transition-all ${
                              step.status === 'completed' ? 'bg-green-500 border-green-500 text-white' :
                              step.status === 'current' ? 'bg-brand border-brand text-white animate-pulse' :
                              step.status === 'failed' ? 'bg-red-500 border-red-500 text-white' :
                              'bg-white border-gray-200 text-gray-400'
                            }`}>
                              {step.status === 'completed' ? <Check className="w-3 h-3" /> : idx + 1}
                            </div>
                            <div className="flex-1">
                              <p className={`text-[11px] font-black uppercase tracking-tight leading-none mb-0.5 ${
                                step.status === 'completed' ? 'text-gray-900' : 
                                step.status === 'current' ? 'text-brand' : 'text-gray-400'
                              }`}>
                                {step.name}
                              </p>
                              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">{step.date}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Order Items */}
                  <div className="space-y-4">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Cart Contents</p>
                    <div className="space-y-3 max-h-48 overflow-y-auto no-scrollbar pr-2">
                       {trackingResult.items ? (
                         trackingResult.items.map((item: any, idx: number) => (
                          <div key={idx} className="flex items-center gap-4 bg-white p-3 rounded-2xl border border-gray-100">
                            <img src={item.image} className="w-10 h-10 rounded-lg object-cover border border-gray-50" alt="" />
                            <div className="flex-1 min-w-0">
                              <p className="text-[11px] font-bold text-gray-900 truncate uppercase tracking-tighter">{item.name}</p>
                              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Quantity: {item.quantity}</p>
                            </div>
                            <Price amount={item.price * item.quantity} className="text-xs font-black opacity-70" />
                          </div>
                        ))
                       ) : (
                         <p className="text-xs text-gray-400 italic text-center py-4">No item details available</p>
                       )}
                    </div>
                  </div>

                  {/* Summary */}
                  <div className="pt-6 border-t border-gray-100 flex justify-between items-end">
                    <div>
                      <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Verified Investment</p>
                      <Price amount={trackingResult.total || 0} className="text-2xl text-gray-900" />
                    </div>
                    <div className="text-right">
                      <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Order Date</p>
                      <p className="text-[10px] font-bold text-gray-900 uppercase">{trackingResult.date || "Processing..."}</p>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={() => setTrackingResult(null)}
                  className="w-full mt-10 py-4 bg-gray-900 hover:bg-brand text-white rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all active:scale-95 shadow-xl shadow-gray-100"
                >
                  Close Chronicle
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Login / Sign Up Modal --- */}
      <AnimatePresence>
        {isAuthModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute inset-0 bg-gray-950/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative bg-white w-full max-w-md rounded-[3rem] shadow-2xl overflow-hidden"
            >
              <button 
                onClick={() => setIsAuthModalOpen(false)}
                className="absolute top-6 right-6 p-2 bg-gray-50 rounded-xl hover:bg-red-50 hover:text-red-500 transition-all z-10"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="p-10 text-center">
                <div className="flex items-center justify-center mx-auto mb-6">
                   <img
                     src="/pokezard-logo.png"
                     alt="Pokezard"
                     width="128"
                     height="96"
                     className="h-24 w-auto object-contain"
                   />
                </div>

                <div className="flex bg-gray-50 p-1.5 rounded-2xl mb-8">
                   <button 
                      onClick={() => {
                        setAuthMode('login');
                        setAuthError(null);
                      }}
                      className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${authMode === 'login' ? 'bg-white text-[#2A599D] shadow-sm' : 'text-gray-400'}`}
                   >
                     Login
                   </button>
                   <button 
                      onClick={() => {
                        setAuthMode('signup');
                        setAuthError(null);
                      }}
                      className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${authMode === 'signup' ? 'bg-white text-[#2A599D] shadow-sm' : 'text-gray-400'}`}
                   >
                     Sign Up
                   </button>
                </div>

                <h2 className="text-3xl font-black italic uppercase tracking-tighter mb-2">
                  {authMode === 'login' ? 'Welcome Back' : 'Join the Club'}
                </h2>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-8">
                  {authMode === 'login' ? 'Authorized Access to the Vault' : 'Create an Account for Exclusive Drops'}
                </p>

                <form onSubmit={handleEmailAuth} className="space-y-4">
                  <button 
                    type="button"
                    onClick={async () => {
                      setAuthError(null);
                      const result = await signInWithGoogle();
                      if (!result.ok) {
                        setAuthError(result.error || "Google sign in failed.");
                      }
                    }}
                    className="w-full flex items-center justify-center gap-4 bg-white border-2 border-gray-100 px-6 py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-gray-100 hover:bg-gray-50 active:scale-95 transition-all"
                  >
                    <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/smartlock/icon_google.svg" className="w-5 h-5" alt="" />
                    Continue with Google
                  </button>
                  
                  <div className="relative py-2">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-100"></div></div>
                    <div className="relative flex justify-center text-[8px] font-black uppercase tracking-[0.3em] text-gray-300 bg-white px-2">OR</div>
                  </div>

                  <div className="space-y-3 text-left">
                    {authError && (
                      <div className="bg-red-50 text-red-500 p-3 rounded-xl text-[10px] font-bold text-center">
                        {authError}
                      </div>
                    )}
                    {authMode === 'signup' && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                      >
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-1 block underline decoration-brand/30">FullName</label>
                        <input 
                          required
                          type="text" 
                          value={authName}
                          onChange={(e) => setAuthName(e.target.value)}
                          placeholder="Your Name..." 
                          className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all mb-3"
                        />
                      </motion.div>
                    )}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-1 block underline decoration-brand/30">Email Address</label>
                      <input 
                        required
                        type="email" 
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Neural ID..." 
                        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-1 block underline decoration-brand/30">Password</label>
                      <input 
                        required
                        type="password" 
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Access Key..." 
                        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all"
                      />
                      <p className="text-[8px] font-bold text-gray-400 uppercase mt-1 ml-1">Password must be at least 6 characters</p>
                    </div>
                    <button 
                      type="submit"
                      disabled={authLoading}
                      className={`w-full py-4 bg-[#2A599D] text-[#FBD641] rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-blue-100 active:scale-95 transition-all ${authLoading ? 'opacity-50 cursor-wait' : 'hover:opacity-90'}`}
                    >
                      {authLoading ? 'Verifying...' : (authMode === 'login' ? 'Authorize Access' : 'Create Neural Identity')}
                    </button>
                  </div>
                </form>

                <p className="mt-8 text-[9px] text-gray-400 leading-relaxed">
                  By continuing, you agree to our <span className="text-[#2A599D] underline cursor-pointer">Terms of Service</span> and <span className="text-[#2A599D] underline cursor-pointer">Privacy Policy</span>.
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      
      {/* --- Scroll To Top --- */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={scrollToTop}
            aria-label="Scroll to top"
            className="fixed bottom-6 right-6 z-[60] w-12 h-12 bg-[#2A599D] text-[#FBD641] rounded-2xl flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-transform group"
          >
            <ChevronRight className="w-5 h-5 -rotate-90 group-hover:-translate-y-0.5 transition-transform" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* --- Zoomed Image Modal --- */}
      <AnimatePresence>
        {zoomedImage && (
          <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setZoomedImage(null)}
              className="absolute inset-0 bg-black/90 backdrop-blur-xl cursor-pointer"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative max-w-7xl max-h-[90vh] w-full h-full flex items-center justify-center pointer-events-none"
            >
              <button 
                onClick={() => setZoomedImage(null)}
                className="absolute top-4 right-4 sm:top-8 sm:right-8 z-10 p-3 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-full shadow-lg transition-colors pointer-events-auto"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </button>
              <img 
                src={zoomedImage} 
                className="max-w-full max-h-full object-contain pointer-events-auto shadow-2xl rounded-2xl" 
                alt="Zoomed" 
                onClick={(e) => e.stopPropagation()}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Toast System --- */}
      <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[200] flex flex-col gap-3 items-center pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
              className={`
                pointer-events-auto px-6 py-4 rounded-2xl shadow-2xl backdrop-blur-xl border flex items-center gap-3 min-w-[300px]
                ${toast.type === 'success' ? 'bg-green-500/90 text-white border-green-400' : 
                  toast.type === 'error' ? 'bg-red-500/90 text-white border-red-400' : 
                  'bg-gray-900/90 text-white border-gray-700'}
              `}
            >
              {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 flex-shrink-0" />}
              {toast.type === 'error' && <X className="w-5 h-5 flex-shrink-0" />}
              {toast.type === 'info' && <ShieldCheck className="w-5 h-5 flex-shrink-0" />}
              <span className="text-xs font-black uppercase tracking-widest">{toast.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
