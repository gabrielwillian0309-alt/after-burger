"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { addons as fallbackAddons, categories, neighborhoods, products as fallbackProducts } from "@/data/menu";
import { supabase } from "../lib/supabase";

const neonColors = ["#9B00FF", "#6D28D9", "#F2E9DC", "#2A2A2F", "#9B00FF"];

export default function Home() {
  const [cart, setCart] = useState<any[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<any[]>([]);
  const [menuAddons, setMenuAddons] = useState<any[]>(fallbackAddons);
  const [productAddons, setProductAddons] = useState<any[]>([]);
  const [note, setNote] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [menuProducts, setMenuProducts] = useState<any[]>(fallbackProducts);

  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    deliveryType: "Entrega",
    cep: "",
    street: "",
    number: "",
    neighborhood: "",
    complement: "",
    payment: "Pix",
    changeFor: "",
  });

  const [lastOrder, setLastOrder] = useState<any | null>(null);
  const [trackingOpen, setTrackingOpen] = useState(false);

  const [neighborhoodSearch, setNeighborhoodSearch] = useState("");
  const [showNeighborhoods, setShowNeighborhoods] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);

  const [manualStoreOpen, setManualStoreOpen] = useState(true);
  const [pauseOrders, setPauseOrders] = useState(false);
  const [pauseMessage, setPauseMessage] = useState(
    "Muitos pedidos no momento, tente novamente em alguns minutos."
  );

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const automaticOpen =
    currentMinutes >= 18 * 60 + 30 || currentMinutes <= 2 * 60;

  /*
    Controle operacional:
    - manualStoreOpen vem do painel admin.
    - se a loja estiver aberta no admin, ela abre mesmo fora do horário automático.
    - se estiver fechada no admin, ela fecha mesmo dentro do horário.
  */
  const isOpen = manualStoreOpen && !pauseOrders;

  useEffect(() => {
    async function loadStoreSettings() {
      const { data } = await supabase
        .from("store_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (data) {
        setManualStoreOpen(data.store_open ?? true);
        setPauseOrders(data.pause_orders ?? false);

        if (data.pause_message) {
          setPauseMessage(data.pause_message);
        }
      }
    }

    loadStoreSettings();

    const channel = supabase
      .channel("store-settings")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "store_settings",
        },
        (payload: any) => {
          const settings = payload.new;

          if (!settings) return;

          setManualStoreOpen(settings.store_open ?? true);
          setPauseOrders(settings.pause_orders ?? false);

          if (settings.pause_message) {
            setPauseMessage(settings.pause_message);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const savedCart = localStorage.getItem("after-cart");
    const savedCustomer = localStorage.getItem("after-customer");
    const savedOrder = localStorage.getItem("after-last-order");

    if (savedOrder) {
      try {
        setLastOrder(JSON.parse(savedOrder));
      } catch {
        localStorage.removeItem("after-last-order");
      }
    }

    if (savedCart) {
      try {
        setCart(JSON.parse(savedCart));
      } catch {
        localStorage.removeItem("after-cart");
      }
    }

    if (savedCustomer) {
      try {
        setCustomer(JSON.parse(savedCustomer));
      } catch {
        localStorage.removeItem("after-customer");
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("after-cart", JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem("after-customer", JSON.stringify(customer));
  }, [customer]);

  useEffect(() => {
    if (!lastOrder?.id || String(lastOrder.id).startsWith("local-")) return;

    let active = true;

    async function updateTracking() {
      const { data, error } = await supabase
        .from("orders")
        .select("id,status,total,created_at,customer_phone")
        .eq("id", lastOrder.id)
        .single();

      if (!active || error || !data) return;

      setLastOrder((prev: any) => ({
        ...prev,
        ...data,
      }));

      localStorage.setItem(
        "after-last-order",
        JSON.stringify({
          ...lastOrder,
          ...data,
        })
      );
    }

    updateTracking();

    const interval = window.setInterval(updateTracking, 8000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [lastOrder?.id]);

  useEffect(() => {
    async function loadProducts() {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("active", true)
        .order("id", { ascending: true });

      if (error) {
        console.error("Erro ao carregar produtos:", error);
        setMenuProducts(fallbackProducts);
        return;
      }

      if (!data || data.length === 0) {
        setMenuProducts(fallbackProducts);
        return;
      }

      setMenuProducts(data);
    }

    loadProducts();

    const channel = supabase
      .channel("products-site-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "products",
        },
        () => {
          loadProducts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);


  useEffect(() => {
    async function loadAddons() {
      const { data, error } = await supabase
        .from("addons")
        .select("*")
        .eq("active", true)
        .order("name", { ascending: true });

      if (error) {
        console.error("Erro ao carregar adicionais:", error);
        setMenuAddons(fallbackAddons);
        return;
      }

      setMenuAddons(data && data.length > 0 ? data : fallbackAddons);
    }

    async function loadProductAddons() {
      const { data, error } = await supabase
        .from("product_addons")
        .select("*");

      if (error) {
        console.error("Erro ao carregar regras de adicionais:", error);
        setProductAddons([]);
        return;
      }

      setProductAddons(data || []);
    }

    loadAddons();
    loadProductAddons();

    const addonsChannel = supabase
      .channel("addons-site-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "addons",
        },
        () => {
          loadAddons();
        }
      )
      .subscribe();

    const productAddonsChannel = supabase
      .channel("product-addons-site-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "product_addons",
        },
        () => {
          loadProductAddons();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(addonsChannel);
      supabase.removeChannel(productAddonsChannel);
    };
  }, []);


  const popularNeighborhoods = neighborhoods.filter(
    (item: any) => item.popular
  );

  const filteredNeighborhoods = neighborhoods
    .filter((item: any) =>
      item.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .includes(
          neighborhoodSearch
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
        )
    )
    .slice(0, 8);

  const selectedNeighborhood = neighborhoods.find(
    (item) => item.name === customer.neighborhood
  );

  const deliveryFee =
    customer.deliveryType === "Entrega" ? selectedNeighborhood?.fee || 0 : 0;

  const subtotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.finalPrice, 0),
    [cart]
  );

  const total = subtotal + deliveryFee;

  const featuredProducts = [
    ...menuProducts.filter((product) => product.name === "Big After"),
    ...menuProducts.filter((product) => product.featured && product.name !== "Big After"),
    ...menuProducts.filter((product) =>
      ["Neon Cheese", "Midnight Boss"].includes(product.name)
    ),
  ]
    .filter(Boolean)
    .filter(
      (product, index, array) =>
        array.findIndex((item) => item.id === product.id) === index
    )
    .slice(0, 3);

  const safeFeaturedProducts =
    featuredProducts.length > 0 ? featuredProducts : menuProducts.slice(0, 3);

  const heroProduct =
    menuProducts.find((product) => product.name === "Big After") ||
    safeFeaturedProducts[0] ||
    menuProducts[0];

  function scrollToMenu() {
    document.getElementById("cardapio")?.scrollIntoView({
      behavior: "smooth",
    });
  }

  function scrollToCategory(categoryId: string) {
    setActiveCategory(categoryId);
    document.getElementById(categoryId)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function productAcceptsAddons(product: any) {
    return ["classicos", "assinaturas", "especiais", "monstros", "combos"].includes(
      product?.category
    );
  }

  function getProductAvailableAddons(product: any) {
    if (!productAcceptsAddons(product)) return [];

    const activeAddons = menuAddons.filter((addon: any) => addon.active !== false);

    if (!product?.id) return activeAddons;

    const allowedIds = productAddons
      .filter((item: any) => String(item.product_id) === String(product.id))
      .map((item: any) => String(item.addon_id));

    if (productAddons.length === 0) {
      return activeAddons;
    }

    return activeAddons.filter((addon: any) => allowedIds.includes(String(addon.id)));
  }

  function productNeedsFullImageFrame(product: any) {
    return ["combos", "bebidas", "sobremesas", "porcoes"].includes(
      product?.category
    );
  }

  function continueOrder(categoryId?: string) {
    setCartOpen(false);

    window.setTimeout(() => {
      if (categoryId) {
        scrollToCategory(categoryId);
      } else {
        scrollToMenu();
      }
    }, 120);
  }


  function normalizeText(value: string) {
    return value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function findNeighborhoodByCepName(neighborhoodName: string) {
    const normalizedCepNeighborhood = normalizeText(neighborhoodName);

    return neighborhoods.find((item: any) => {
      const normalizedItemName = normalizeText(item.name);

      return (
        normalizedItemName === normalizedCepNeighborhood ||
        normalizedItemName.includes(normalizedCepNeighborhood) ||
        normalizedCepNeighborhood.includes(normalizedItemName)
      );
    });
  }

  async function searchCep(rawCep: string) {
    const cleanCep = rawCep.replace(/\D/g, "");

    setCustomer((prev) => ({
      ...prev,
      cep: rawCep,
    }));

    if (cleanCep.length !== 8) return;

    try {
      setCepLoading(true);

      const response = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
      const data = await response.json();

      if (data?.erro) {
        alert("CEP não encontrado. Você pode preencher o endereço manualmente.");
        return;
      }

      const matchedNeighborhood = findNeighborhoodByCepName(data.bairro || "");

      setCustomer((prev) => ({
        ...prev,
        cep: rawCep,
        street: data.logradouro || prev.street,
        neighborhood: matchedNeighborhood?.name || prev.neighborhood,
      }));

      if (matchedNeighborhood) {
        setNeighborhoodSearch(matchedNeighborhood.name);
      } else if (data.bairro) {
        setNeighborhoodSearch(data.bairro);
      }
    } catch (error) {
      console.error(error);
      alert("Não conseguimos consultar o CEP agora. Preencha manualmente.");
    } finally {
      setCepLoading(false);
    }
  }

  function openProduct(product: any) {
    if (!isOpen) {
      alert(pauseOrders ? pauseMessage : "Estamos fechados no momento.");
      return;
    }

    setSelectedProduct(product);
    setSelectedAddons([]);
    setNote("");
  }

  function toggleAddon(addon: any) {
    const exists = selectedAddons.find((item) => item.id === addon.id);

    if (exists) {
      setSelectedAddons((prev) => prev.filter((item) => item.id !== addon.id));
    } else {
      setSelectedAddons((prev) => [...prev, addon]);
    }
  }

  function addToCart() {
    if (!selectedProduct) return;

    const availableAddons = getProductAvailableAddons(selectedProduct);
    const validAddons = selectedAddons.filter((addon: any) =>
      availableAddons.some((availableAddon: any) => String(availableAddon.id) === String(addon.id))
    );

    const addonsTotal = validAddons.reduce(
      (acc, addon) => acc + addon.price,
      0
    );

    const item = {
      ...selectedProduct,
      addons: validAddons,
      note,
      quantity: 1,
      unitPrice: selectedProduct.price + addonsTotal,
      finalPrice: selectedProduct.price + addonsTotal,
    };

    setCart((prev) => [...prev, item]);
    setSelectedProduct(null);
    setSelectedAddons([]);
    setNote("");
    setCartOpen(true);
  }

  function increaseQuantity(index: number) {
    const updatedCart = [...cart];
    updatedCart[index].quantity += 1;
    updatedCart[index].finalPrice += updatedCart[index].unitPrice;
    setCart(updatedCart);
  }

  function decreaseQuantity(index: number) {
    const updatedCart = [...cart];

    if (updatedCart[index].quantity === 1) {
      updatedCart.splice(index, 1);
    } else {
      updatedCart[index].quantity -= 1;
      updatedCart[index].finalPrice -= updatedCart[index].unitPrice;
    }

    setCart(updatedCart);
  }

  function clearOrder() {
    setCart([]);
    localStorage.removeItem("after-cart");
  }

  function openCheckout() {
    if (!isOpen) {
      alert(pauseOrders ? pauseMessage : "Estamos fechados no momento.");
      return;
    }

    if (cart.length === 0) {
      alert("Seu carrinho está vazio.");
      return;
    }

    setCartOpen(false);
    setCheckoutOpen(true);
  }

  function getOrderStatusIndex(status: string) {
    const normalized = String(status || "novo").toLowerCase();

    if (["novo", "recebido", "pending"].includes(normalized)) return 0;
    if (["preparando", "em_preparo", "preparation"].includes(normalized)) return 1;
    if (["finalizado", "pronto", "ready"].includes(normalized)) return 2;
    if (["entregando", "saiu_entrega", "out_for_delivery"].includes(normalized)) return 3;
    if (["entregue", "delivered"].includes(normalized)) return 4;

    return 0;
  }

  function getOrderStatusLabel(status: string) {
    const normalized = String(status || "novo").toLowerCase();

    if (["novo", "recebido", "pending"].includes(normalized)) return "Pedido recebido";
    if (["preparando", "em_preparo", "preparation"].includes(normalized)) return "Em preparação";
    if (["finalizado", "pronto", "ready"].includes(normalized)) return "Pedido pronto";
    if (["entregando", "saiu_entrega", "out_for_delivery"].includes(normalized)) return "Saiu para entrega";
    if (["entregue", "delivered"].includes(normalized)) return "Entregue";
    if (["cancelado", "canceled"].includes(normalized)) return "Cancelado";

    return "Pedido recebido";
  }

  function getOrderStatusMessage(status: string) {
    const normalized = String(status || "novo").toLowerCase();

    if (["novo", "recebido", "pending"].includes(normalized)) {
      return "Recebemos seu pedido. Já já ele entra na chapa.";
    }

    if (["preparando", "em_preparo", "preparation"].includes(normalized)) {
      return "Seu pedido está sendo preparado agora.";
    }

    if (["finalizado", "pronto", "ready"].includes(normalized)) {
      return "Seu pedido ficou pronto.";
    }

    if (["entregando", "saiu_entrega", "out_for_delivery"].includes(normalized)) {
      return "Seu pedido saiu para entrega.";
    }

    if (["entregue", "delivered"].includes(normalized)) {
      return "Pedido entregue. Valeu por pedir na After.";
    }

    if (["cancelado", "canceled"].includes(normalized)) {
      return "Esse pedido foi cancelado.";
    }

    return "Acompanhamento atualizado automaticamente.";
  }

  function openMyOrders() {
    const savedOrder = localStorage.getItem("after-last-order");

    if (!lastOrder && savedOrder) {
      try {
        setLastOrder(JSON.parse(savedOrder));
      } catch {
        localStorage.removeItem("after-last-order");
      }
    }

    if (lastOrder || savedOrder) {
      setTrackingOpen(true);
      setCartOpen(false);
      setCheckoutOpen(false);
      return;
    }

    alert("Você ainda não tem pedidos para acompanhar neste aparelho.");
  }

  async function finishOrder() {
    if (!isOpen) {
      alert(pauseOrders ? pauseMessage : "Estamos fechados no momento.");
      return;
    }

    if (cart.length === 0) {
      alert("Seu carrinho está vazio.");
      return;
    }

    if (!customer.name.trim()) {
      alert("Informe seu nome.");
      return;
    }

    if (!customer.phone.trim()) {
      alert("Informe seu telefone.");
      return;
    }

    if (customer.deliveryType === "Entrega") {
      if (!customer.street.trim()) {
        alert("Informe a rua.");
        return;
      }

      if (!customer.number.trim()) {
        alert("Informe o número.");
        return;
      }

      if (!customer.neighborhood) {
        alert("Selecione o bairro para calcular a taxa de entrega.");
        return;
      }
    }

    const itemsText = cart
      .map((item, index) => {
        const addonsText =
          item.addons.length > 0
            ? `\nAdicionais: ${item.addons
                .map((addon: any) => addon.name)
                .join(", ")}`
            : "";

        const noteText = item.note ? `\nObservação: ${item.note}` : "";

        return `${index + 1}. ${item.name}
Quantidade: ${item.quantity}
Valor: R$ ${item.finalPrice.toFixed(2)}${addonsText}${noteText}`;
      })
      .join("\n\n");

    const addressText =
      customer.deliveryType === "Entrega"
        ? `CEP: ${customer.cep || "Não informado"}
Rua: ${customer.street}
Número: ${customer.number}
Bairro: ${customer.neighborhood}
Zona: ${selectedNeighborhood?.zone || "Não calculada"}
Complemento: ${customer.complement || "Não informado"}`
        : `Retirada no balcão`;

    const changeText =
      customer.payment === "Dinheiro"
        ? `\nTroco para: ${customer.changeFor || "Não informado"}`
        : "";

    const finalMessage = encodeURIComponent(`
🛒 NOVO PEDIDO - AFTER BURGER

━━━━━━━━━━━━━━━

👤 CLIENTE

Nome: ${customer.name}
Telefone: ${customer.phone}

━━━━━━━━━━━━━━━

🍔 PEDIDO

${itemsText}

━━━━━━━━━━━━━━━

📍 ENTREGA / RETIRADA

${addressText}

━━━━━━━━━━━━━━━

💳 PAGAMENTO

Método: ${customer.payment}${changeText}

━━━━━━━━━━━━━━━

💵 RESUMO

Subtotal: R$ ${subtotal.toFixed(2)}
Taxa de entrega: R$ ${deliveryFee.toFixed(2)}

TOTAL FINAL: R$ ${total.toFixed(2)}

━━━━━━━━━━━━━━━

AFTER BURGER 🍔
A fome não dorme.
`);

    const whatsappUrl = `https://wa.me/5515991242760?text=${finalMessage}`;

    /*
      Safari/iPhone bloqueia pop-up quando window.open acontece depois de await.
      Então criamos a aba imediatamente no clique.
    */
    const whatsappWindow = window.open("", "_blank");

    const provisionalOrder = {
      id: `local-${Date.now()}`,
      status: "novo",
      total,
      created_at: new Date().toISOString(),
      customer_phone: customer.phone,
      local: true,
    };

    setLastOrder(provisionalOrder);
    setTrackingOpen(true);
    localStorage.setItem("after-last-order", JSON.stringify(provisionalOrder));

    const orderData = {
      customer_name: customer.name,
      customer_phone: customer.phone,
      items: cart,
      delivery_type: customer.deliveryType,
      address: {
        cep: customer.cep,
        street: customer.street,
        number: customer.number,
        neighborhood: customer.neighborhood,
        zone: selectedNeighborhood?.zone || null,
        complement: customer.complement,
      },
      payment: {
        method: customer.payment,
        change_for: customer.changeFor,
      },
      subtotal,
      delivery_fee: deliveryFee,
      total,
      status: "novo",
    };

    const { data, error } = await supabase
      .from("orders")
      .insert(orderData)
      .select("id,status,total,created_at,customer_phone")
      .single();

    if (error) {
      console.error(error);

      const fallbackInsert = await supabase.from("orders").insert(orderData);

      if (fallbackInsert.error) {
        console.error(fallbackInsert.error);

        if (whatsappWindow) {
          whatsappWindow.close();
        }

        alert("Erro ao salvar pedido.");
        return;
      }
    }

    const savedOrder = {
      id: data?.id || provisionalOrder.id,
      status: data?.status || "novo",
      total: data?.total || total,
      created_at: data?.created_at || provisionalOrder.created_at,
      customer_phone: data?.customer_phone || customer.phone,
      local: !data?.id,
    };

    setLastOrder(savedOrder);
    setTrackingOpen(true);
    localStorage.setItem("after-last-order", JSON.stringify(savedOrder));

    if (whatsappWindow) {
      whatsappWindow.location.href = whatsappUrl;
    } else {
      window.location.href = whatsappUrl;
    }

    setCart([]);
    setCheckoutOpen(false);
    localStorage.removeItem("after-cart");
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#050505] text-white [background-image:radial-gradient(circle_at_20%_0%,rgba(155,0,255,.12),transparent_26%),linear-gradient(90deg,rgba(255,255,255,.025)_1px,transparent_1px),linear-gradient(rgba(255,255,255,.018)_1px,transparent_1px)] [background-size:auto,72px_72px,72px_72px]">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Barlow+Condensed:ital,wght@0,400;0,700;0,900;1,700&display=swap');

        :root {
          --purple: #9B00FF;
          --deep-purple: #4C148F;
          --cream: #F2E9DC;
          --black: #050505;
          --concrete: #141414;
          --card: #101010;
        }

        * { box-sizing: border-box; }
        .font-bebas { font-family: 'Bebas Neue', sans-serif; }
        .font-barlow { font-family: 'Barlow Condensed', sans-serif; }

        @keyframes flicker {
          0%, 100% { opacity: 1; transform: rotate(-1deg); }
          50% { opacity: .88; transform: rotate(1deg); }
        }

        @keyframes float {
          0%, 100% { transform: translateY(0) rotate(-5deg); }
          50% { transform: translateY(-10px) rotate(-3deg); }
        }

        @keyframes sprayShift {
          0%, 100% { transform: translate3d(0,0,0) rotate(0deg); }
          50% { transform: translate3d(8px,-6px,0) rotate(.4deg); }
        }

        @keyframes pulseLogo {
          0%, 100% { filter: drop-shadow(4px 5px 0 rgba(0,0,0,.9)); }
          50% { filter: drop-shadow(6px 7px 0 rgba(0,0,0,.95)); }
        }

        @keyframes streetButton {
          0%, 100% { transform: translate(0,0) rotate(-.4deg); }
          50% { transform: translate(1px,-1px) rotate(.3deg); }
        }

        .cyber-grid {
          background-image:
            repeating-linear-gradient(0deg, rgba(255,255,255,.035) 0 1px, transparent 1px 9px),
            repeating-linear-gradient(90deg, rgba(0,0,0,.18) 0 1px, transparent 1px 14px),
            radial-gradient(circle at 24% 30%, rgba(155,0,255,.20), transparent 20%),
            radial-gradient(circle at 74% 28%, rgba(255,255,255,.08), transparent 16%);
          background-size: 100% 100%, 100% 100%, 460px 460px, 540px 540px;
          mask-image: linear-gradient(to bottom, transparent, black 8%, black 92%, transparent);
        }

        .noise:before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: .28;
          mix-blend-mode: screen;
          background-image:
            radial-gradient(circle at 16% 22%, rgba(155,0,255,.45), transparent 2px),
            radial-gradient(circle at 18% 24%, rgba(155,0,255,.38), transparent 10px),
            radial-gradient(circle at 76% 32%, rgba(242,233,220,.24), transparent 2px),
            linear-gradient(118deg, transparent 0 18%, rgba(155,0,255,.18) 19% 20%, transparent 21% 100%),
            linear-gradient(58deg, transparent 0 58%, rgba(242,233,220,.10) 59% 60%, transparent 61% 100%);
          background-size: 32px 32px, 240px 240px, 44px 44px, 310px 310px, 260px 260px;
        }

        .hero-bg {
          background:
            linear-gradient(180deg, rgba(5,5,5,.28), rgba(5,5,5,.88)),
            radial-gradient(circle at 18% 24%, rgba(155,0,255,.30), transparent 22%),
            radial-gradient(circle at 78% 18%, rgba(242,233,220,.10), transparent 24%),
            linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px),
            linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px),
            linear-gradient(135deg, #1b1b1d 0%, #0b0b0c 48%, #171717 100%);
          background-size: auto, auto, auto, 96px 96px, 96px 96px, auto;
        }

        .glass {
          background:
            linear-gradient(145deg, rgba(22,22,22,.96), rgba(7,7,7,.92));
          border: 1px solid rgba(255,255,255,.10);
          box-shadow: 8px 8px 0 rgba(0,0,0,.70);
          backdrop-filter: none;
        }

        .clip-slant {
          clip-path: polygon(5% 0, 100% 0, 95% 100%, 0% 100%);
        }

        .text-stroke {
          -webkit-text-stroke: 1px rgba(242,233,220,.16);
          text-shadow: 7px 7px 0 rgba(0,0,0,.82);
        }

        .street-sticker {
          box-shadow: 7px 7px 0 rgba(0,0,0,.78);
          transform: rotate(-1deg);
        }

        .street-card {
          box-shadow: 10px 10px 0 rgba(0,0,0,.62);
          border: 2px solid rgba(255,255,255,.10);
        }

        .flicker { animation: flicker 3.2s infinite; }
        .float-burger { animation: float 4.6s ease-in-out infinite; }
        .logo-pulse { animation: pulseLogo 2.8s ease-in-out infinite; }
        .scanline { animation: sprayShift 7s ease-in-out infinite; }
        .glow-button { animation: streetButton 2.8s ease-in-out infinite; }

        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }

        input, select, textarea {
          background: #070707;
          border: 1px solid rgba(255,255,255,.14);
          border-radius: 14px;
          color: white;
          padding: 14px;
          outline: none;
          width: 100%;
          font-family: 'Barlow Condensed', sans-serif;
          font-weight: 700;
          letter-spacing: .02em;
        }

        input:focus, select:focus, textarea:focus {
          border-color: #9B00FF;
          box-shadow: 5px 5px 0 rgba(155,0,255,.18);
        }

        option {
          background: #050505;
          color: white;
        }
      `}</style>

      <div className="fixed left-0 right-0 top-0 z-[60] border-b border-[#9B00FF]/30 bg-[#080808]/95 px-4 py-2 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <p className="text-[10px] font-black tracking-[0.25em] text-[#F2E9DC]">
            {pauseOrders ? "PEDIDOS PAUSADOS" : manualStoreOpen ? "AFTER ONLINE" : "AFTER OFFLINE"}
          </p>
          <p className="text-[10px] font-black tracking-[0.18em] text-zinc-400">
            DELIVERY • 18:30 — 02:00
          </p>
        </div>
      </div>

      <section className="noise hero-bg relative min-h-screen overflow-hidden pt-12">
        <div className="cyber-grid absolute inset-0 opacity-80" />
        <div className="pointer-events-none absolute left-4 top-28 z-10 -rotate-6 font-bebas text-7xl text-[#9B00FF]/20 md:left-16 md:text-9xl">
          AFTER
        </div>
        <div className="pointer-events-none absolute bottom-24 right-4 z-10 rotate-6 font-bebas text-6xl text-white/10 md:right-16 md:text-8xl">
          2AM
        </div>
        <div className="scanline pointer-events-none absolute left-0 right-0 top-0 z-20 h-px bg-white/30" />
        <div className="absolute -left-32 top-20 h-[420px] w-[420px] rounded-full bg-[#9B00FF]/16 blur-[110px]" />
        <div className="absolute -right-28 top-36 h-[360px] w-[360px] rounded-full bg-[#9B00FF]/14 blur-[110px]" />
        <div className="absolute bottom-12 left-[20%] h-[280px] w-[280px] rounded-full bg-[#F2E9DC]/7 blur-[100px]" />

        <nav className="relative z-30 mx-auto flex max-w-7xl items-center justify-between px-4 py-5">
          <motion.div
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.85 }}
            className="flex items-center gap-3"
          >
            <img
              src="/icon-512.png"
              alt="After Burger"
              className="logo-pulse h-14 w-14 rounded-2xl border border-[#9B00FF]/40 object-cover saturate-[1.06] brightness-[1.02] shadow-[8px_8px_0_rgba(0,0,0,.72)]"
            />
            <div>
              <p className="font-bebas text-3xl leading-none tracking-wider">
                <span className="text-[#9B00FF]">AFTER</span>{" "}
                <span className="text-white">BURGER</span>
              </p>
              <p className="text-[9px] font-black tracking-[0.28em] text-[#F2E9DC]">
                A FOME NÃO DORME
              </p>
            </div>
          </motion.div>

          <motion.button
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              if (lastOrder || localStorage.getItem("after-last-order")) {
                openMyOrders();
              } else {
                setCartOpen(true);
              }
            }}
            className="clip-slant border border-[#9B00FF]/60 bg-[#9B00FF]/15 px-6 py-3 font-barlow text-sm font-black uppercase tracking-[0.16em] text-white shadow-[8px_8px_0_rgba(0,0,0,.72)]"
          >
            {lastOrder ? "Meus pedidos" : `Pedido (${cart.length})`}
          </motion.button>
        </nav>

        <div className="relative z-20 mx-auto grid min-h-[calc(100vh-140px)] max-w-7xl grid-cols-1 items-center gap-6 px-4 pb-16 lg:grid-cols-[1.05fr_.95fr]">
          <div className="order-2 lg:order-1">
            <motion.div
              initial={{ opacity: 0, y: 34 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.955 }}
              className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#F2E9DC]/40 bg-[#0B0B0B]/90 px-4 py-2 backdrop-blur-sm"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isOpen ? "bg-[#F2E9DC]" : "bg-red-500"
                }`}
              />
              <span className="text-[10px] font-black uppercase tracking-[0.25em] text-[#F2E9DC]">
                {pauseOrders ? "Pedidos pausados" : manualStoreOpen ? "Aberto agora" : "Fechado no momento"}
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 46 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.72, delay: 0.1 }}
              className="relative"
            >
              <h1 className="font-bebas text-[clamp(5.6rem,20vw,13rem)] leading-[0.72] tracking-wide">
                <span className="block text-white text-stroke drop-shadow-[8px_8px_0_rgba(0,0,0,.72)]">
                  A FOME
                </span>
                <span className="flicker ml-[8%] block text-[#9B00FF] drop-shadow-[8px_8px_0_rgba(0,0,0,.72)]">
                  NÃO
                </span>
                <span className="ml-[20%] block text-[#F2E9DC] drop-shadow-[8px_8px_0_rgba(0,0,0,.72)]">
                  DORME
                </span>
              </h1>
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.85, delay: 0.22 }}
              className="mt-5 max-w-md font-barlow text-xl font-light leading-snug text-zinc-300 md:text-2xl"
            >
              Smash pesado, madrugada e fome sem frescura.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.85, delay: 0.34 }}
              className="mt-8 grid max-w-xl grid-cols-3 gap-3"
            >
              {[
                ["02:00", "madrugada", "#9B00FF"],
                ["SMASH", "na chapa", "#F2E9DC"],
                ["QUALIDADE", "premium", "#9B00FF"],
              ].map(([big, small, color]) => (
                <div
                  key={big}
                  className="glass rounded-2xl border border-white/10 p-4"
                  style={{ boxShadow: `0 0 32px ${color}22` }}
                >
                  <p className="font-bebas text-3xl leading-none" style={{ color }}>
                    {big}
                  </p>
                  <p className="mt-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
                    {small}
                  </p>
                </div>
              ))}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.85, delay: 0.45 }}
              className="mt-8 flex gap-3"
            >
              <button
                onClick={scrollToMenu}
                className="glow-button clip-slant flex-1 bg-[#9B00FF] px-6 py-5 font-bebas text-2xl tracking-widest text-white shadow-[8px_8px_0_rgba(0,0,0,.72)]"
              >
                Pedir agora
              </button>
              <button
                onClick={scrollToMenu}
                className="clip-slant flex-1 border-2 border-[#F2E9DC] bg-[#0B0B0B]/90 px-6 py-5 font-bebas text-2xl tracking-widest text-[#F2E9DC] shadow-[8px_8px_0_rgba(0,0,0,.72)]"
              >
                Ver cardápio
              </button>
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, scale: 0.82, rotate: -9 }}
            animate={{ opacity: 1, scale: 1, rotate: -4 }}
            transition={{ duration: 0.9, delay: 0.15 }}
            className="order-1 flex justify-center lg:order-2 lg:justify-end"
          >
            <div className="relative w-full max-w-[560px] lg:max-w-[760px]">
              <div className="absolute inset-4 rounded-full bg-[#9B00FF]/22 blur-[90px]" />
              <div className="absolute -inset-10 rounded-full bg-[#9B00FF]/12 blur-[105px]" />
              <div className="absolute bottom-8 left-8 right-8 h-16 rounded-full bg-black/80 blur-2xl" />

              <div className="absolute -left-4 top-10 z-20 rotate-[-8deg] rounded-2xl border border-[#F2E9DC]/35 bg-[#0B0B0B]/95 px-4 py-3 backdrop-blur-sm">
                <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">
                  Mais pedido
                </p>
                <p className="font-bebas text-3xl leading-none text-[#F2E9DC]">
                  {heroProduct?.name || "Big Prime"}
                </p>
              </div>

              <div className="absolute -right-2 bottom-16 z-20 rotate-[7deg] rounded-2xl border border-[#9B00FF]/35 bg-[#0B0B0B]/95 px-4 py-3 backdrop-blur-sm">
                <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">
                  A partir de
                </p>
                <p className="font-bebas text-3xl leading-none text-[#16A34A]">
                  R$ {Number(heroProduct?.price || 0).toFixed(2).replace(".", ",")}
                </p>
              </div>

              <motion.img
                src={heroProduct?.image}
                alt={heroProduct?.name || "After Burger"}
                animate={{ y: [0, -12, 0], rotate: [-5, -3.5, -5] }}
                transition={{ duration: 7, repeat: Infinity }}
                className="relative z-10 w-[112%] max-w-none -translate-x-[4%] rotate-[-5deg] object-contain saturate-[1.05] brightness-[1.02] drop-shadow-[0_32px_75px_rgba(0,0,0,.9)] lg:w-[122%]"
              />
            </div>
          </motion.div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#07070B] via-[#07070B]/45 to-transparent" />
      </section>

      {safeFeaturedProducts.length > 0 && (
        <section className="relative overflow-hidden border-y border-black/5 bg-[#F3EFE8] px-4 py-20 text-black">
          <div className="pointer-events-none absolute inset-0 opacity-[0.18] mix-blend-multiply [background-image:radial-gradient(circle_at_1px_1px,rgba(0,0,0,.18)_1px,transparent_0)] [background-size:22px_22px]" />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,.45),transparent_34%,rgba(155,0,255,.05)_70%,transparent)]" />
          <div className="absolute -left-28 top-0 h-[320px] w-[320px] rounded-full bg-[#9B00FF]/10 blur-[100px]" />

          <div className="mx-auto max-w-7xl">
            <motion.div
              initial={{ opacity: 0, y: 26 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="mb-8 flex items-end justify-between"
            >
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.3em] text-[#9B00FF]">
                  Favoritos da casa
                </p>
                <h2 className="font-bebas text-6xl leading-none text-[#111114] md:text-7xl">
                  Mais <span className="text-[#9B00FF]">brabos</span>
                </h2>
              </div>
              <span className="hidden font-bebas text-8xl text-[#9B00FF]/20 md:block">
                ♛
              </span>
            </motion.div>

            <div className="scrollbar-hide flex snap-x gap-5 overflow-x-auto pb-5 md:grid md:grid-cols-3 md:overflow-visible">
              {safeFeaturedProducts.map((product, index) => {
                const accent = neonColors[index % neonColors.length];

                return (
                  <motion.article
                    key={product.id}
                    initial={{ opacity: 0, y: 28 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: index * 0.08 }}
                    whileHover={{ y: -6, rotate: -1 }}
                    className="min-w-[280px] snap-center overflow-hidden rounded-[2rem] border-2 border-black/15 bg-[#111114] shadow-[10px_10px_0_rgba(0,0,0,.55)] md:min-w-0 md:even:mt-10"
                    style={{ boxShadow: `0 18px 55px rgba(0,0,0,.22), 0 0 20px ${accent}12` }}
                  >
                    <button
                      onClick={() => openProduct(product)}
                      disabled={!isOpen}
                      className="block w-full text-left disabled:opacity-50"
                    >
                      <div
                        className={`relative overflow-hidden ${
                          productNeedsFullImageFrame(product)
                            ? "aspect-square bg-black"
                            : "h-44 md:h-60"
                        }`}
                      >
                        <div
                          className="absolute inset-0 opacity-40"
                          style={{
                            background: `radial-gradient(circle at 50% 38%, ${accent}28, transparent 62%)`,
                          }}
                        />
                        <img
                          src={product.image}
                          alt={product.name}
                          className={`relative z-10 h-full w-full transition duration-500 ${
                            productNeedsFullImageFrame(product)
                              ? "object-contain saturate-[1.05] brightness-[1.02] p-1 hover:scale-[1.03]"
                              : "object-cover saturate-[1.06] brightness-[1.02] hover:scale-[1.025]"
                          }`}
                        />
                        <span
                          className="absolute left-4 top-4 z-20 rounded-full border bg-black/60 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em]"
                          style={{ borderColor: accent, color: accent }}
                        >
                          #{index + 1} TOP
                        </span>
                      </div>

                      <div className="p-5">
                        <h3 className="font-bebas text-4xl leading-none text-white">
                          {product.name}
                        </h3>
                        <p className="mt-3 line-clamp-2 font-barlow text-sm leading-relaxed text-zinc-400">
                          {product.description}
                        </p>
                        <div className="mt-5 flex items-center justify-between">
                          <p className="font-bebas text-4xl leading-none text-[#16A34A]">
                            R$ {product.price.toFixed(2).replace(".", ",")}
                          </p>
                          <span className="rounded-xl bg-[#9B00FF] px-4 py-3 font-barlow text-sm font-black uppercase tracking-widest text-white">
                            Pedir +
                          </span>
                        </div>
                      </div>
                    </button>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className="bg-[#050505] px-4 py-12">
        <div className="mx-auto max-w-7xl">
          <p className="text-[11px] font-black uppercase tracking-[0.3em] text-[#F2E9DC]">
            Navegue rápido
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {categories.map((category, index) => {
              const color = neonColors[index % neonColors.length];
              const icons = ["🍔", "🔥", "🥤", "👑", "⚡"];
              const isActive = activeCategory === category.id;

              return (
                <motion.button
                  key={category.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.05 }}
                  onClick={() => scrollToCategory(category.id)}
                  className={`glass rounded-2xl border p-4 text-center transition ${
                    isActive ? "border-[#F2E9DC]" : "border-white/10"
                  }`}
                  style={{ boxShadow: isActive ? `0 0 28px ${color}33` : "" }}
                >
                  <div className="text-3xl">{icons[index % icons.length]}</div>
                  <p className="mt-2 font-barlow text-sm font-black uppercase text-zinc-300">
                    {category.name}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </div>
      </section>

      {(!manualStoreOpen || pauseOrders) && (
        <section className="bg-[#07070B] px-4 py-6">
          <div className="mx-auto max-w-7xl">
            <div
              className={`rounded-3xl border px-6 py-5 text-center ${
                pauseOrders
                  ? "border-yellow-400/30 bg-yellow-400/10"
                  : "border-red-500/30 bg-red-500/10"
              }`}
            >
              <p
                className={`font-barlow text-xs font-black uppercase tracking-[0.3em] ${
                  pauseOrders ? "text-yellow-300" : "text-red-300"
                }`}
              >
                {pauseOrders ? "Pedidos pausados" : "Loja fechada"}
              </p>

              <h2 className="mt-2 font-bebas text-4xl text-white">
                {pauseOrders ? pauseMessage : "Voltaremos em breve"}
              </h2>

              <p className="mt-2 font-barlow text-zinc-400">
                {pauseOrders
                  ? "Você ainda pode olhar o cardápio, mas não será possível finalizar agora."
                  : "O cardápio continua disponível para consulta."}
              </p>
            </div>
          </div>
        </section>
      )}

      <section id="cardapio" className="relative bg-[#08080D] px-4 py-20">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10">
            <p className="text-[11px] font-black uppercase tracking-[0.3em] text-[#9B00FF]">
              Cardápio After
            </p>
            <h2 className="font-bebas text-6xl leading-none text-white md:text-8xl">
              Escolha seu <span className="text-[#9B00FF]">after</span>
            </h2>
          </div>

          {categories.map((category) => {
            const categoryProducts = menuProducts.filter(
              (product) => product.category === category.id
            );

            if (categoryProducts.length === 0) return null;

            return (
              <div key={category.id} id={category.id} className="mb-16 scroll-mt-28">
                <div className="mb-6 flex items-center gap-4">
                  <div className="h-px flex-1 bg-gradient-to-r from-[#9B00FF]/60 to-transparent" />
                  <h3 className="font-bebas text-4xl tracking-wider text-[#9B00FF]">
                    {category.name}
                  </h3>
                  <div className="h-px flex-1 bg-gradient-to-l from-[#9B00FF]/60 to-transparent" />
                </div>

                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {categoryProducts.map((product, index) => {
                    const accent = neonColors[index % neonColors.length];

                    return (
                      <motion.article
                        key={product.id}
                        initial={{ opacity: 0, y: 26 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: (index % 3) * 0.06 }}
                        className="group overflow-hidden rounded-[2rem] border border-white/10 bg-[#0D0D14] md:odd:-translate-y-2"
                      >
                        <div
                          className={`relative overflow-hidden ${
                            productNeedsFullImageFrame(product)
                              ? "aspect-square bg-black"
                              : "h-48 md:h-56"
                          }`}
                        >
                          <img
                            src={product.image}
                            alt={product.name}
                            className={`h-full w-full transition duration-500 ${
                              productNeedsFullImageFrame(product)
                                ? "object-contain saturate-[1.05] brightness-[1.02] p-1 group-hover:scale-[1.03]"
                                : "object-cover saturate-[1.06] brightness-[1.02] group-hover:scale-[1.025]"
                            }`}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D14] via-transparent to-transparent" />
                          <span
                            className="absolute left-4 top-4 rounded-full border bg-black/60 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em]"
                            style={{ borderColor: accent, color: accent }}
                          >
                            {product.category === "combos"
                            ? "PARTY"
                            : product.category === "bebidas"
                            ? "LATA"
                            : product.category === "sobremesas"
                            ? "SHAKE"
                            : product.category === "porcoes"
                            ? "PORÇÃO"
                            : product.category === "monstros"
                            ? "MONSTRO"
                            : product.category === "especiais"
                            ? "SPECIAL"
                            : "AFTER"}
                          </span>
                        </div>

                        <div className="p-5">
                          <h3 className="font-bebas text-4xl leading-none text-white">
                            {product.name}
                          </h3>
                          <p className="mt-2 line-clamp-3 font-barlow text-sm leading-relaxed text-zinc-400">
                            {product.description}
                          </p>
                          <div className="mt-5 flex items-center justify-between">
                            <p className="font-bebas text-4xl text-[#16A34A]">
                              R$ {product.price.toFixed(2).replace(".", ",")}
                            </p>
                            <button
                              onClick={() => openProduct(product)}
                              disabled={!isOpen}
                              className="rounded-xl border border-[#9B00FF]/50 px-4 py-3 font-barlow text-sm font-black uppercase tracking-widest text-[#9B00FF] disabled:opacity-40"
                            >
                              {isOpen ? "Montar" : pauseOrders ? "Pausado" : "Fechado"}
                            </button>
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="noise relative overflow-hidden bg-black px-4 py-20">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(155,0,255,.20),transparent_38%)]" />
        <div className="relative z-10 mx-auto max-w-5xl text-center">
          <p className="font-bebas text-[clamp(4rem,14vw,10rem)] leading-[0.78]">
            <span className="block text-white">ABERTO</span>
            <span className="block text-[#9B00FF] drop-shadow-[8px_8px_0_rgba(0,0,0,.72)]">
              ENQUANTO
            </span>
            <span className="block text-[#F2E9DC]">A CIDADE DORME</span>
          </p>
          <button
            onClick={scrollToMenu}
            className="clip-slant mt-8 bg-[#9B00FF] px-10 py-5 font-bebas text-3xl tracking-widest text-white shadow-[8px_8px_0_rgba(0,0,0,.72)]"
          >
            COMEÇAR O AFTER
          </button>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#050505] px-4 py-8 text-center">
        <p className="text-[10px] uppercase tracking-[0.3em] text-zinc-500">
          AFTER BURGER © 2026 — A FOME NÃO DORME
        </p>
      </footer>


      {/* Meus pedidos */}
      <AnimatePresence>
        {trackingOpen && lastOrder && (
          <motion.div
            key="orders-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ y: 80, scale: 0.96 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 80, scale: 0.96 }}
              className="max-h-[92svh] w-full overflow-y-auto rounded-t-[2rem] border border-[#F2E9DC]/30 bg-[#08080D] p-5 sm:max-w-xl sm:rounded-[2rem]"
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <p className="font-barlow text-xs font-black uppercase tracking-[0.3em] text-[#F2E9DC]">
                    Meus pedidos
                  </p>
                  <h2 className="mt-1 font-bebas text-5xl leading-none text-white">
                    {getOrderStatusLabel(lastOrder.status)}
                  </h2>
                  <p className="mt-2 font-barlow text-sm text-zinc-500">
                    Pedido #{String(lastOrder.id || "").slice(0, 8)}
                  </p>
                </div>

                <button
                  onClick={() => setTrackingOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-zinc-400"
                >
                  ✕
                </button>
              </div>

              <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                <p className="font-barlow text-base text-zinc-300">
                  {getOrderStatusMessage(lastOrder.status)}
                </p>

                <div className="mt-5 grid grid-cols-5 gap-2">
                  {["Recebido", "Preparo", "Pronto", "Entrega", "Entregue"].map(
                    (step, index) => {
                      const active = index <= getOrderStatusIndex(lastOrder.status);

                      return (
                        <div key={step} className="text-center">
                          <div
                            className={`mx-auto h-2 rounded-full ${
                              active ? "bg-[#F2E9DC]" : "bg-white/10"
                            }`}
                          />
                          <p
                            className={`mt-2 font-barlow text-[10px] font-black uppercase ${
                              active ? "text-[#F2E9DC]" : "text-zinc-600"
                            }`}
                          >
                            {step}
                          </p>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                  <p className="font-barlow text-xs uppercase tracking-widest text-zinc-500">
                    Total
                  </p>
                  <p className="font-bebas text-4xl text-[#16A34A]">
                    R$ {Number(lastOrder.total || 0).toFixed(2).replace(".", ",")}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                  <p className="font-barlow text-xs uppercase tracking-widest text-zinc-500">
                    Atualização
                  </p>
                  <p className="font-barlow text-sm font-black text-zinc-300">
                    Automática
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  setLastOrder(null);
                  setTrackingOpen(false);
                  localStorage.removeItem("after-last-order");
                }}
                className="mt-5 w-full rounded-2xl border border-white/10 py-4 font-barlow font-black uppercase tracking-widest text-zinc-400"
              >
                Limpar acompanhamento
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      {lastOrder && (
        <motion.button
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileTap={{ scale: 0.94 }}
          onClick={openMyOrders}
          className="fixed bottom-6 left-4 z-40 rounded-2xl border border-[#F2E9DC]/40 bg-black/80 px-5 py-4 font-barlow text-sm font-black text-[#F2E9DC] shadow-[8px_8px_0_rgba(0,0,0,.72)] backdrop-blur-sm"
        >
          Meus pedidos
        </motion.button>
      )}

      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.8, type: "spring", stiffness: 260, damping: 20 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setCartOpen(true)}
        className="glow-button fixed bottom-6 right-4 z-40 flex items-center gap-2 rounded-2xl bg-[#9B00FF] px-5 py-4 font-barlow text-sm font-black text-white shadow-2xl"
      >
        <span>🛒</span>
        <span>Carrinho</span>
        {cart.length > 0 && (
          <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F2E9DC] px-1 text-xs text-black">
            {cart.length}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {cartOpen && (
          <>
            <motion.div
              key="cart-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-[#0B0B0B]/95 backdrop-blur-sm"
              onClick={() => setCartOpen(false)}
            />

            <motion.aside
              key="cart-drawer"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 300, damping: 35 }}
              className="fixed right-0 top-0 z-50 flex h-full w-full flex-col border-l border-[#9B00FF]/25 bg-[#08080D] sm:w-[420px]"
            >
              <div className="flex items-center justify-between border-b border-white/10 p-5">
                <div>
                  <h2 className="font-bebas text-4xl leading-none text-[#9B00FF]">
                    Seu pedido
                  </h2>
                  <p className="font-barlow text-sm text-zinc-500">
                    {cart.length} {cart.length === 1 ? "item" : "itens"}
                  </p>
                </div>
                <button
                  onClick={() => setCartOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-zinc-400"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {cart.length === 0 && (
                  <div className="rounded-3xl border border-white/10 p-8 text-center">
                    <p className="font-bebas text-3xl text-white">
                      Carrinho vazio
                    </p>
                    <p className="mt-2 font-barlow text-zinc-500">
                      Escolha um smash para acender a madrugada.
                    </p>
                  </div>
                )}

                {cart.map((item, index) => (
                  <div key={index} className="rounded-3xl border border-white/10 bg-black/30 p-4">
                    <div className="flex gap-4">
                      <img
                        src={item.image}
                        alt={item.name}
                        className={`h-20 w-20 rounded-2xl ${
                          productNeedsFullImageFrame(item)
                            ? "object-contain saturate-[1.05] brightness-[1.02] bg-black p-1"
                            : "object-cover saturate-[1.06] brightness-[1.02]"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bebas text-2xl leading-none text-white">
                          {item.name}
                        </h3>

                        {item.addons.length > 0 && (
                          <p className="mt-1 line-clamp-2 font-barlow text-xs text-zinc-400">
                            + {item.addons.map((addon: any) => addon.name).join(", ")}
                          </p>
                        )}

                        {item.note && (
                          <p className="mt-1 line-clamp-2 font-barlow text-xs text-zinc-500">
                            Obs: {item.note}
                          </p>
                        )}

                        <p className="mt-2 font-bebas text-2xl text-[#16A34A]">
                          R$ {item.finalPrice.toFixed(2).replace(".", ",")}
                        </p>
                      </div>

                      <div className="flex flex-col items-center gap-2">
                        <button
                          onClick={() => increaseQuantity(index)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9B00FF] font-black text-white"
                        >
                          +
                        </button>
                        <span className="font-barlow font-black">{item.quantity}</span>
                        <button
                          onClick={() => decreaseQuantity(index)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 font-black text-white"
                        >
                          −
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-white/10 bg-[#08080D] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="font-barlow text-zinc-400">Subtotal</span>
                  <span className="font-bebas text-4xl text-[#16A34A]">
                    R$ {subtotal.toFixed(2).replace(".", ",")}
                  </span>
                </div>

                <div className="mb-4">
                  <button
                    onClick={() => continueOrder()}
                    className="w-full rounded-2xl border border-[#F2E9DC]/40 bg-[#F2E9DC]/10 py-4 font-barlow font-black text-[#F2E9DC]"
                  >
                    Continuar pedido
                  </button>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {[
                      ["Lanches", "classicos"],
                      ["Combos", "combos"],
                      ["Sobremesas", "sobremesas"],
                      ["Refrigerantes", "bebidas"],
                      ["Porções", "porcoes"],
                    ].map(([label, categoryId]) => (
                      <button
                        key={categoryId}
                        onClick={() => continueOrder(categoryId)}
                        className="rounded-xl bg-white/5 px-3 py-3 font-barlow text-xs font-black uppercase tracking-widest text-zinc-300"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={clearOrder}
                    className="rounded-2xl border border-white/10 py-4 font-barlow font-black text-zinc-300"
                  >
                    Limpar
                  </button>

                  <button
                    onClick={openCheckout}
                    disabled={!isOpen || cart.length === 0}
                    className="rounded-2xl bg-[#9B00FF] py-4 font-barlow font-black text-white disabled:opacity-40"
                  >
                    Finalizar ⚡
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedProduct && (
          <motion.div
            key="product-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ y: 80, scale: 0.96 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 80, scale: 0.96 }}
              className="max-h-[92svh] w-full overflow-y-auto rounded-t-[2rem] border border-[#9B00FF]/30 bg-[#08080D] sm:max-w-2xl sm:rounded-[2rem]"
            >
              <div
                className={`relative overflow-hidden ${
                  productNeedsFullImageFrame(selectedProduct)
                    ? "aspect-square max-h-[78svh] bg-black"
                    : "h-56 sm:h-72"
                }`}
              >
                <img
                  src={selectedProduct.image}
                  alt={selectedProduct.name}
                  className={`h-full w-full ${
                    productNeedsFullImageFrame(selectedProduct)
                      ? "object-contain saturate-[1.05] brightness-[1.02] p-1"
                      : "object-cover saturate-[1.06] brightness-[1.02]"
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08080D] via-transparent to-transparent" />
                <button
                  onClick={() => setSelectedProduct(null)}
                  className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0B0B]/95 text-white"
                >
                  ✕
                </button>
              </div>

              <div className="p-5">
                <h2 className="font-bebas text-5xl leading-none text-white">
                  {selectedProduct.name}
                </h2>
                <p className="mt-2 font-barlow text-zinc-400">
                  {selectedProduct.description}
                </p>
                <p className="mt-4 font-bebas text-5xl text-[#16A34A]">
                  R$ {selectedProduct.price.toFixed(2).replace(".", ",")}
                </p>

                {productAcceptsAddons(selectedProduct) && (
                  <div className="mt-6">
                    <h3 className="font-bebas text-3xl text-[#9B00FF]">
                      Adicionais
                    </h3>

                    {getProductAvailableAddons(selectedProduct).length > 0 ? (
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {getProductAvailableAddons(selectedProduct).map((addon: any) => {
                          const active = selectedAddons.find(
                            (item) => String(item.id) === String(addon.id)
                          );

                          return (
                            <button
                              key={addon.id}
                              onClick={() => toggleAddon(addon)}
                              className={`rounded-2xl border p-4 text-left transition ${
                                active
                                  ? "border-[#F2E9DC] bg-[#F2E9DC]/10"
                                  : "border-white/10 bg-black/30"
                              }`}
                            >
                              <p className="font-barlow font-black text-white">
                                {addon.name}
                              </p>
                              <p className="font-bebas text-2xl text-[#16A34A]">
                                + R$ {Number(addon.price || 0).toFixed(2).replace(".", ",")}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-3 rounded-2xl border border-white/10 bg-black/30 p-4 font-barlow text-sm text-zinc-400">
                        Nenhum adicional liberado para este item.
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-6">
                  <h3 className="font-bebas text-3xl text-[#9B00FF]">
                    Observação
                  </h3>
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Ex: sem cebola, ponto da carne..."
                    className="mt-3 min-h-24"
                  />
                </div>

                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setSelectedProduct(null)}
                    className="rounded-2xl border border-white/10 py-4 font-barlow font-black text-zinc-300"
                  >
                    Cancelar
                  </button>

                  <button
                    onClick={addToCart}
                    className="rounded-2xl bg-[#9B00FF] py-4 font-barlow font-black text-white"
                  >
                    Adicionar
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {checkoutOpen && (
          <motion.div
            key="checkout"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ y: 80, scale: 0.96 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 80, scale: 0.96 }}
              className="max-h-[92svh] w-full overflow-y-auto rounded-t-[2rem] border border-[#9B00FF]/30 bg-[#08080D] p-5 sm:max-w-2xl sm:rounded-[2rem]"
            >
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="font-bebas text-5xl leading-none text-[#9B00FF]">
                    Checkout
                  </h2>
                  <p className="font-barlow text-zinc-400">
                    Finalize pelo WhatsApp.
                  </p>
                </div>

                <button
                  onClick={() => setCheckoutOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-zinc-400"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-5">
                <div>
                  <p className="mb-3 font-bebas text-2xl text-zinc-400">
                    Seus dados
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      value={customer.name}
                      onChange={(e) =>
                        setCustomer({ ...customer, name: e.target.value })
                      }
                      placeholder="Nome"
                    />
                    <input
                      value={customer.phone}
                      onChange={(e) =>
                        setCustomer({ ...customer, phone: e.target.value })
                      }
                      placeholder="Telefone"
                    />
                  </div>
                </div>

                <div>
                  <p className="mb-3 font-bebas text-2xl text-zinc-400">
                    Entrega e pagamento
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      value={customer.deliveryType}
                      onChange={(e) =>
                        setCustomer({
                          ...customer,
                          deliveryType: e.target.value,
                        })
                      }
                    >
                      <option>Entrega</option>
                      <option>Retirada</option>
                    </select>

                    <select
                      value={customer.payment}
                      onChange={(e) =>
                        setCustomer({ ...customer, payment: e.target.value })
                      }
                    >
                      <option>Pix</option>
                      <option>Maquininha de Cartão</option>
                      <option>Dinheiro</option>
                    </select>
                  </div>
                </div>

                {customer.deliveryType === "Entrega" && (
                  <div>
                    <p className="mb-3 font-bebas text-2xl text-zinc-400">
                      Endereço
                    </p>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <input
                          value={customer.cep}
                          onChange={(e) => searchCep(e.target.value)}
                          inputMode="numeric"
                          placeholder="CEP"
                          className="w-full"
                        />

                        <p className="mt-2 text-xs text-zinc-500">
                          {cepLoading
                            ? "Buscando endereço..."
                            : "Digite o CEP para preencher rua e bairro automaticamente."}
                        </p>
                      </div>

                      <input
                        value={customer.street}
                        onChange={(e) =>
                          setCustomer({
                            ...customer,
                            street: e.target.value,
                          })
                        }
                        placeholder="Rua"
                      />

                      <input
                        value={customer.number}
                        onChange={(e) =>
                          setCustomer({
                            ...customer,
                            number: e.target.value,
                          })
                        }
                        placeholder="Número"
                      />

                      <div className="relative sm:col-span-2">
                        <input
                          type="text"
                          value={neighborhoodSearch || customer.neighborhood}
                          onFocus={() => setShowNeighborhoods(true)}
                          onChange={(e) => {
                            setNeighborhoodSearch(e.target.value);

                            setCustomer({
                              ...customer,
                              neighborhood: "",
                            });

                            setShowNeighborhoods(true);
                          }}
                          placeholder="Digite seu bairro"
                          className="w-full rounded-2xl border border-white/10 bg-black/20 px-5 py-4 text-white outline-none backdrop-blur-xl"
                        />

                        {showNeighborhoods && (
                          <div className="absolute z-50 mt-2 max-h-80 w-full overflow-y-auto rounded-2xl border border-white/10 bg-[#111114] p-2 shadow-[0_20px_80px_rgba(0,0,0,.45)] backdrop-blur-sm">
                            {!neighborhoodSearch &&
                              popularNeighborhoods.length > 0 && (
                                <>
                                  <p className="px-3 py-2 text-xs font-black uppercase tracking-[0.25em] text-[#F2E9DC]">
                                    Mais pedidos
                                  </p>

                                  {popularNeighborhoods.map((item: any) => (
                                    <button
                                      key={item.name}
                                      type="button"
                                      onClick={() => {
                                        setCustomer({
                                          ...customer,
                                          neighborhood: item.name,
                                        });

                                        setNeighborhoodSearch(item.name);
                                        setShowNeighborhoods(false);
                                      }}
                                      className="mb-1 flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition hover:bg-white/5"
                                    >
                                      <div>
                                        <p className="font-black text-white">
                                          {item.name}
                                        </p>

                                        <p className="text-sm text-zinc-400">
                                          {item.city || "Sorocaba"}
                                        </p>
                                      </div>

                                      <span className="font-black text-[#16A34A]">
                                        R$ {Number(item.fee)
                                          .toFixed(2)
                                          .replace(".", ",")}
                                      </span>
                                    </button>
                                  ))}
                                </>
                              )}

                            {filteredNeighborhoods.map((item: any) => (
                              <button
                                key={item.name}
                                type="button"
                                onClick={() => {
                                  setCustomer({
                                    ...customer,
                                    neighborhood: item.name,
                                  });

                                  setNeighborhoodSearch(item.name);
                                  setShowNeighborhoods(false);
                                }}
                                className="mb-1 flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition hover:bg-white/5"
                              >
                                <div>
                                  <p className="font-black text-white">
                                    {item.name}
                                  </p>

                                  <p className="text-sm text-zinc-400">
                                    {item.city || "Sorocaba"}
                                  </p>
                                </div>

                                <span className="font-black text-[#16A34A]">
                                  R$ {Number(item.fee)
                                    .toFixed(2)
                                    .replace(".", ",")}
                                </span>
                              </button>
                            ))}

                            {neighborhoodSearch &&
                              filteredNeighborhoods.length === 0 && (
                                <div className="rounded-2xl border border-yellow-400/20 bg-yellow-400/10 p-4">
                                  <p className="font-black text-yellow-300">
                                    Não encontramos seu bairro.
                                  </p>

                                  <p className="mt-1 text-sm text-zinc-300">
                                    Chame no WhatsApp para verificarmos a entrega.
                                  </p>

                                  <a
                                    href="https://wa.me/5515991242760"
                                    target="_blank"
                                    className="mt-3 inline-flex rounded-xl bg-[#25D366] px-4 py-3 font-black text-black"
                                  >
                                    Falar no WhatsApp
                                  </a>
                                </div>
                              )}
                          </div>
                        )}
                      </div>

                      <input
                        value={customer.complement}
                        onChange={(e) =>
                          setCustomer({
                            ...customer,
                            complement: e.target.value,
                          })
                        }
                        placeholder="Complemento"
                        className="sm:col-span-2"
                      />
                    </div>
                  </div>
                )}

                {customer.payment === "Dinheiro" && (
                  <input
                    value={customer.changeFor}
                    onChange={(e) =>
                      setCustomer({
                        ...customer,
                        changeFor: e.target.value,
                      })
                    }
                    placeholder="Troco para quanto?"
                  />
                )}

                <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                  <div className="flex justify-between font-barlow text-zinc-400">
                    <span>Subtotal</span>
                    <span>R$ {subtotal.toFixed(2).replace(".", ",")}</span>
                  </div>
                  <div className="mt-2 flex justify-between font-barlow text-zinc-400">
                    <span>Entrega</span>
                    <span>R$ {deliveryFee.toFixed(2).replace(".", ",")}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
                    <span className="font-barlow text-zinc-400">Total</span>
                    <span className="font-bebas text-5xl text-[#16A34A]">
                      R$ {total.toFixed(2).replace(".", ",")}
                    </span>
                  </div>
                </div>

                <button
                  onClick={finishOrder}
                  className="glow-button w-full rounded-2xl bg-[#9B00FF] py-5 font-barlow text-lg font-black text-white"
                >
                  Enviar no WhatsApp ⚡
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
