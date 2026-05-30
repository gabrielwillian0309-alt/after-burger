"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

const STATUS_FLOW = [
  {
    value: "novo",
    label: "Novo pedido",
    shortLabel: "Novo",
    color: "red",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/35",
    buttonClass: "bg-red-500 hover:bg-red-600 text-white",
  },
  {
    value: "preparando",
    label: "Em preparação",
    shortLabel: "Preparo",
    color: "yellow",
    badgeClass: "bg-yellow-400/15 text-yellow-300 border-yellow-400/35",
    buttonClass: "bg-yellow-400 hover:bg-yellow-500 text-black",
  },
  {
    value: "finalizado",
    label: "Pedido pronto",
    shortLabel: "Pronto",
    color: "purple",
    badgeClass: "bg-purple-500/15 text-purple-300 border-purple-500/35",
    buttonClass: "bg-purple-500 hover:bg-purple-600 text-white",
  },
  {
    value: "entregando",
    label: "Saiu para entrega",
    shortLabel: "Entrega",
    color: "blue",
    badgeClass: "bg-blue-500/15 text-blue-300 border-blue-500/35",
    buttonClass: "bg-blue-500 hover:bg-blue-600 text-white",
  },
  {
    value: "entregue",
    label: "Entregue",
    shortLabel: "Entregue",
    color: "lime",
    badgeClass: "bg-[#C8FF00]/15 text-[#C8FF00] border-[#C8FF00]/35",
    buttonClass: "bg-[#C8FF00] hover:bg-lime-300 text-black",
  },
  {
    value: "cancelado",
    label: "Cancelado",
    shortLabel: "Cancelado",
    color: "zinc",
    badgeClass: "bg-zinc-700/30 text-zinc-300 border-zinc-600",
    buttonClass: "bg-zinc-700 hover:bg-zinc-600 text-white",
  },
];

const ACTIVE_STATUSES = ["novo", "preparando", "finalizado", "entregando"];
const PRODUCT_CATEGORIES = [
  { id: "classicos", label: "Clássicos" },
  { id: "assinaturas", label: "Assinaturas" },
  { id: "especiais", label: "Especiais" },
  { id: "monstros", label: "Monstros" },
  { id: "combos", label: "Combos" },
  { id: "porcoes", label: "Porções" },
  { id: "bebidas", label: "Bebidas" },
  { id: "sobremesas", label: "Sobremesas" },
];

type AdminTab =
  | "dashboard"
  | "pedidos"
  | "produtos"
  | "loja"
  | "entrega"
  | "relatorios"
  | "historico";

function normalizeStatus(status: string) {
  const normalized = String(status || "novo").toLowerCase();

  if (normalized === "preparo") return "preparando";
  if (normalized === "entrega") return "entregando";
  if (normalized === "pronto") return "finalizado";

  if (
    [
      "novo",
      "preparando",
      "finalizado",
      "entregando",
      "entregue",
      "cancelado",
    ].includes(normalized)
  ) {
    return normalized;
  }

  return "novo";
}

function getStatusConfig(status: string) {
  const normalized = normalizeStatus(status);

  return STATUS_FLOW.find((item) => item.value === normalized) || STATUS_FLOW[0];
}

function getStatusIndex(status: string) {
  const normalized = normalizeStatus(status);

  if (normalized === "cancelado") return -1;

  return Math.max(
    STATUS_FLOW.filter((item) => item.value !== "cancelado").findIndex(
      (item) => item.value === normalized
    ),
    0
  );
}

function formatCurrency(value: number) {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatDate(value: string) {
  if (!value) return "";

  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getMinutesSince(value: string) {
  if (!value) return 0;

  return Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60000)
  );
}

function getDelayClass(minutes: number, status: string) {
  const normalized = normalizeStatus(status);

  if (["entregue", "cancelado"].includes(normalized)) {
    return "border-zinc-800";
  }

  if (minutes >= 55) return "border-red-500/60 shadow-[0_0_35px_rgba(239,68,68,.16)]";
  if (minutes >= 35) return "border-yellow-400/50 shadow-[0_0_28px_rgba(250,204,21,.12)]";

  return "border-zinc-800";
}

function getOrderSearchText(order: any) {
  return [
    order.customer_name,
    order.customer_phone,
    order.delivery_type,
    order.status,
    order.address?.street,
    order.address?.number,
    order.address?.neighborhood,
    order.address?.cep,
    ...(order.items || []).map((item: any) => item.name),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function getAddressText(order: any) {
  if (order.delivery_type === "Retirada") return "Retirada no balcão";

  return `${order.address?.street || ""}, ${order.address?.number || ""} - ${
    order.address?.neighborhood || ""
  }`;
}

function sanitizeCsv(value: any) {
  const text = String(value ?? "").replace(/"/g, '""');

  return `"${text}"`;
}

export default function AdminPage() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<AdminTab>("dashboard");
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [addonsList, setAddonsList] = useState<any[]>([]);
  const [productAddons, setProductAddons] = useState<any[]>([]);
  const [editingAddon, setEditingAddon] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState<"hoje" | "semana" | "todos">("hoje");

  const [storeOpen, setStoreOpen] = useState(true);
  const [pauseOrders, setPauseOrders] = useState(false);
  const [pauseMessage, setPauseMessage] = useState(
    "Muitos pedidos no momento, tente novamente em alguns minutos."
  );

  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [deliveryBaseFee, setDeliveryBaseFee] = useState("5.99");
  const [deliveryPerKmFee, setDeliveryPerKmFee] = useState("1.50");
  const [deliveryMaxKm, setDeliveryMaxKm] = useState("10");
  const [deliveryOutMessage, setDeliveryOutMessage] = useState(
    "Seu endereço está fora do nosso raio de entrega no momento. Chame no WhatsApp para verificarmos uma exceção."
  );

  const [soundEnabled, setSoundEnabled] = useState(false);
  const [autoPrintEnabled, setAutoPrintEnabled] = useState(false);
  const [qzConnected, setQzConnected] = useState(false);
  const [qzPrinterName, setQzPrinterName] = useState("");
  const [newOrderFlash, setNewOrderFlash] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [cancelingOrder, setCancelingOrder] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const audioContextRef = useRef<AudioContext | null>(null);
  const notificationAudioRef = useRef<HTMLAudioElement | null>(null);
  const soundEnabledRef = useRef(false);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const ordersInitializedRef = useRef(false);

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfToday.getDate() - 7);

  const normalizedOrders = useMemo(
    () =>
      orders.map((order) => ({
        ...order,
        normalizedStatus: normalizeStatus(order.status),
      })),
    [orders]
  );

  const activeOrders = useMemo(
    () =>
      normalizedOrders.filter((order) =>
        ACTIVE_STATUSES.includes(order.normalizedStatus)
      ),
    [normalizedOrders]
  );

  const historyOrders = useMemo(
    () =>
      normalizedOrders.filter((order) => {
        const isHistory = ["entregue", "cancelado"].includes(
          order.normalizedStatus
        );

        if (!isHistory) return false;
        if (historyFilter === "todos") return true;

        const created = new Date(order.created_at || "");
        if (historyFilter === "hoje") return created >= startOfToday;

        return created >= startOfWeek;
      }),
    [normalizedOrders, historyFilter]
  );

  const filteredActiveOrders = useMemo(() => {
    const search = query.trim().toLowerCase();

    return activeOrders.filter((order) =>
      search ? getOrderSearchText(order).includes(search) : true
    );
  }, [activeOrders, query]);

  const filteredProducts = useMemo(() => {
    const search = productQuery.trim().toLowerCase();

    return products.filter((product) =>
      search
        ? [product.name, product.description, product.category]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(search)
        : true
    );
  }, [products, productQuery]);

  const todayOrders = useMemo(
    () =>
      normalizedOrders.filter((order) => {
        if (!order.created_at) return false;
        return new Date(order.created_at) >= startOfToday;
      }),
    [normalizedOrders]
  );

  const stats = useMemo(() => {
    const deliveredToday = todayOrders.filter(
      (order) => order.normalizedStatus === "entregue"
    );

    const validRevenueOrders = todayOrders.filter(
      (order) => order.normalizedStatus !== "cancelado"
    );

    const revenue = validRevenueOrders.reduce(
      (acc, order) => acc + Number(order.total || 0),
      0
    );

    const ticket =
      validRevenueOrders.length > 0 ? revenue / validRevenueOrders.length : 0;

    return {
      active: activeOrders.length,
      novos: activeOrders.filter((order) => order.normalizedStatus === "novo")
        .length,
      preparando: activeOrders.filter(
        (order) => order.normalizedStatus === "preparando"
      ).length,
      prontos: activeOrders.filter(
        (order) => order.normalizedStatus === "finalizado"
      ).length,
      entregando: activeOrders.filter(
        (order) => order.normalizedStatus === "entregando"
      ).length,
      deliveredToday: deliveredToday.length,
      ordersToday: todayOrders.length,
      revenue,
      ticket,
      activeProducts: products.filter((product) => product.active).length,
      inactiveProducts: products.filter((product) => !product.active).length,
    };
  }, [activeOrders, todayOrders, products]);

  const productRanking = useMemo(() => {
    const ranking = new Map<string, { name: string; quantity: number; total: number }>();

    todayOrders.forEach((order) => {
      if (normalizeStatus(order.status) === "cancelado") return;

      (order.items || []).forEach((item: any) => {
        const current = ranking.get(item.name) || {
          name: item.name,
          quantity: 0,
          total: 0,
        };

        current.quantity += Number(item.quantity || 1);
        current.total += Number(item.finalPrice || 0);

        ranking.set(item.name, current);
      });
    });

    return Array.from(ranking.values()).sort(
      (a, b) => b.quantity - a.quantity
    );
  }, [todayOrders]);

  const neighborhoodRanking = useMemo(() => {
    const ranking = new Map<string, number>();

    todayOrders.forEach((order) => {
      if (normalizeStatus(order.status) === "cancelado") return;

      const neighborhood =
        order.delivery_type === "Retirada"
          ? "Retirada"
          : order.address?.neighborhood || "Não informado";

      ranking.set(neighborhood, (ranking.get(neighborhood) || 0) + 1);
    });

    return Array.from(ranking.entries())
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity);
  }, [todayOrders]);

  const paymentRanking = useMemo(() => {
    const ranking = new Map<string, number>();

    todayOrders.forEach((order) => {
      if (normalizeStatus(order.status) === "cancelado") return;

      const method = order.payment?.method || "Não informado";
      ranking.set(method, (ranking.get(method) || 0) + 1);
    });

    return Array.from(ranking.entries())
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity);
  }, [todayOrders]);

  function createBeep(frequency: number, startTime: number, duration: number) {
    if (!audioContextRef.current) return;

    const audioContext = audioContextRef.current;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(0.2, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  }

  function playNewOrderSound() {
    if (!soundEnabledRef.current) return;

    try {
      if (!notificationAudioRef.current) {
        notificationAudioRef.current = new Audio("/sounds/new-order.mp3");
        notificationAudioRef.current.volume = 1;
      }

      notificationAudioRef.current.currentTime = 0;

      notificationAudioRef.current.play().catch((error) => {
        console.error("Erro ao tocar áudio:", error);
      });
    } catch (error) {
      console.error(error);
    }
  }

  async function enableSound() {
    try {
      if (!notificationAudioRef.current) {
        notificationAudioRef.current = new Audio("/sounds/new-order.mp3");
        notificationAudioRef.current.volume = 1;
      }

      await notificationAudioRef.current.play();
      notificationAudioRef.current.pause();
      notificationAudioRef.current.currentTime = 0;

      soundEnabledRef.current = true;
      setSoundEnabled(true);
    } catch (error) {
      const AudioContextClass =
        (window as any).AudioContext || (window as any).webkitAudioContext;

      if (!AudioContextClass) {
        alert("Este navegador não suporta áudio automático.");
        return;
      }

      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextClass();
      }

      const audioContext = audioContextRef.current;

      if (!audioContext) {
        alert("Não foi possível iniciar o áudio.");
        return;
      }

      if (audioContext.state === "suspended") {
        await audioContext.resume();
      }

      soundEnabledRef.current = true;
      setSoundEnabled(true);

      const now = audioContext.currentTime;

      createBeep(740, now, 0.12);
      createBeep(980, now + 0.14, 0.14);
    }
  }

  async function disableSound() {
    soundEnabledRef.current = false;
    setSoundEnabled(false);

    if (audioContextRef.current?.state === "running") {
      await audioContextRef.current.suspend();
    }
  }

  async function toggleSound() {
    if (soundEnabledRef.current) {
      await disableSound();
    } else {
      await enableSound();
    }
  }

  function loadQzScript() {
    return new Promise<void>((resolve, reject) => {
      const existingQz = (window as any).qz || (globalThis as any).qz;

      if (existingQz) {
        (window as any).qz = existingQz;
        resolve();
        return;
      }

      const existingScript = document.getElementById("qz-tray-script");

      if (existingScript) {
        existingScript.addEventListener("load", () => {
          const loadedQz = (window as any).qz || (globalThis as any).qz;

          if (loadedQz) {
            (window as any).qz = loadedQz;
            resolve();
          } else {
            reject(new Error("qz-tray.js carregou, mas window.qz não apareceu."));
          }
        });

        existingScript.addEventListener("error", () =>
          reject(new Error("Erro ao carregar /qz-tray.js."))
        );

        return;
      }

      const script = document.createElement("script");
      script.id = "qz-tray-script";
      script.src = "/qz-tray.js";
      script.async = false;

      script.onload = () => {
        const loadedQz = (window as any).qz || (globalThis as any).qz;

        if (loadedQz) {
          (window as any).qz = loadedQz;
          resolve();
        } else {
          console.error("qz-tray.js carregou, mas o objeto qz não ficou disponível.", {
            windowQz: (window as any).qz,
            globalQz: (globalThis as any).qz,
          });

          reject(new Error("qz-tray.js carregou, mas window.qz não apareceu."));
        }
      };

      script.onerror = () => reject(new Error("Erro ao carregar /qz-tray.js."));

      document.body.appendChild(script);
    });
  }

  function cleanPrintText(value: any) {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7E\n]/g, "")
      .trim();
  }

  function cutText(value: any, max = 32) {
    const text = cleanPrintText(value);

    return text.length > max ? `${text.slice(0, max - 1)}` : text;
  }

  function centerText(value: string, width = 32) {
    const text = cutText(value, width);
    const left = Math.max(0, Math.floor((width - text.length) / 2));

    return `${" ".repeat(left)}${text}`;
  }

  function leftRight(left: any, right: any, width = 32) {
    const l = cutText(left, width);
    const r = cutText(right, width);
    const space = Math.max(1, width - l.length - r.length);

    return `${l}${" ".repeat(space)}${r}`;
  }

  function wrapText(value: any, width = 32) {
    const words = cleanPrintText(value).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";

    words.forEach((word) => {
      if (!current) {
        current = word;
        return;
      }

      if (`${current} ${word}`.length <= width) {
        current = `${current} ${word}`;
      } else {
        lines.push(current);
        current = word;
      }
    });

    if (current) lines.push(current);

    return lines;
  }

  function buildKitchenTicketText(order: any) {
    const ESC = "\x1B";
    const GS = "\x1D";

    const init = `${ESC}@`;
    const alignLeft = `${ESC}a\x00`;
    const alignCenter = `${ESC}a\x01`;
    const boldOn = `${ESC}E\x01`;
    const boldOff = `${ESC}E\x00`;
    const doubleOn = `${GS}!\x11`;
    const doubleOff = `${GS}!\x00`;
    const cutPaper = `${GS}V\x00`;

    const width = 28;
    const line = "-".repeat(width);
    const bigLine = "=".repeat(width);

    const createdAt = new Date(order.created_at || Date.now()).toLocaleString(
      "pt-BR",
      {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }
    );

    const items = (order.items || [])
      .map((item: any) => {
        const quantity = item.quantity || 1;
        const name = cleanPrintText(item.name);
        const title = `${quantity}x ${name}`;

        const titleLines = wrapText(title, width).map((line, index) =>
          index === 0 ? `${boldOn}${line}${boldOff}` : `   ${line}`
        );

        const addons =
          item.addons?.length > 0
            ? item.addons.flatMap((addon: any) =>
                wrapText(`+ ${addon.name}`, width - 2).map((line) => `  ${line}`)
              )
            : [];

        const note = item.note
          ? [
              `${boldOn}  OBS:${boldOff}`,
              ...wrapText(item.note, width - 4).map((line) => `  ! ${line}`),
            ]
          : [];

        return [...titleLines, ...addons, ...note].join("\n");
      })
      .join(`\n${line}\n`);

    const addressLines =
      order.delivery_type === "Retirada"
        ? ["RETIRADA NO BALCAO"]
        : [
            ...(order.address?.cep ? [`CEP: ${order.address.cep}`] : []),
            ...wrapText(
              `${order.address?.street || ""}, ${order.address?.number || ""}`,
              width
            ),
            ...wrapText(order.address?.neighborhood || "", width),
            ...(order.address?.complement
              ? wrapText(`Compl: ${order.address.complement}`, width)
              : []),
          ];

    return [
      init,
      alignCenter,
      boldOn,
      doubleOn,
      "AFTER",
      "\n",
      "BURGER",
      doubleOff,
      boldOff,
      "\n",
      "A fome nao dorme",
      "\n",
      createdAt,
      "\n",
      alignLeft,
      bigLine,
      "\n",
      boldOn,
      leftRight("PEDIDO", `#${String(order.id || "").slice(0, 8)}`, width),
      boldOff,
      "\n",
      leftRight("Tipo", order.delivery_type || "Entrega", width),
      leftRight("Pagto", order.payment?.method || "Nao informado", width),
      bigLine,
      "\n",
      boldOn,
      "CLIENTE",
      boldOff,
      "\n",
      cutText(order.customer_name || "Nao informado", width),
      "\n",
      cutText(order.customer_phone || "", width),
      "\n",
      line,
      "\n",
      boldOn,
      "ITENS",
      boldOff,
      "\n",
      items || "Sem itens",
      "\n",
      line,
      "\n",
      boldOn,
      order.delivery_type === "Retirada" ? "RETIRADA" : "ENTREGA",
      boldOff,
      "\n",
      addressLines.join("\n"),
      "\n",
      line,
      "\n",
      leftRight(
        "Subtotal",
        `R$ ${Number(order.subtotal || 0).toFixed(2).replace(".", ",")}`,
        width
      ),
      leftRight(
        "Entrega",
        `R$ ${Number(order.delivery_fee || 0).toFixed(2).replace(".", ",")}`,
        width
      ),
      boldOn,
      "\n",
      "TOTAL",
      "\n",
      doubleOn,
      `R$ ${Number(order.total || 0).toFixed(2).replace(".", ",")}`,
      doubleOff,
      boldOff,
      "\n",
      bigLine,
      "\n\n",
      alignCenter,
      "OBRIGADO PELO PEDIDO",
      "\n\n\n",
      cutPaper,
    ].join("");
  }

  async function connectQzTray(showAlert = true) {
    try {
      await loadQzScript();

      const qz = (window as any).qz;

      if (!qz) {
        alert("QZ Tray não carregou. Confirme se o programa está instalado e aberto.");
        return false;
      }

      if (!qz.websocket.isActive()) {
        await qz.websocket.connect();
      }

      const defaultPrinter = await qz.printers.getDefault();

      setQzConnected(true);
      setQzPrinterName(defaultPrinter || "Impressora padrão");

      if (showAlert) {
        alert(`QZ conectado: ${defaultPrinter || "impressora padrão"}`);
      }

      return true;
    } catch (error) {
      console.error(error);
      setQzConnected(false);
      alert("Não foi possível conectar ao QZ Tray. Abra o QZ Tray no PC e autorize a conexão.");
      return false;
    }
  }

  async function printOrderWithQz(order: any) {
    await loadQzScript();

    const qz = (window as any).qz;

    if (!qz) {
      throw new Error("QZ Tray não está disponível.");
    }

    if (!qz.websocket.isActive()) {
      const connected = await connectQzTray(false);

      if (!connected) {
        throw new Error("QZ Tray não conectado.");
      }
    }

    const printer = qzPrinterName || (await qz.printers.getDefault());
    const config = qz.configs.create(printer, {
      encoding: "CP850",
      copies: 1,
      rasterize: false,
      margins: 0,
      altPrinting: false,
    });

    const data = [
      {
        type: "raw",
        format: "plain",
        data: buildKitchenTicketText(order),
      },
    ];

    await qz.print(config, data);

    setQzConnected(true);
    setQzPrinterName(printer);
  }

  function buildKitchenTicket(order: any) {
    const itemsHtml = (order.items || [])
      .map((item: any) => {
        const addons =
          item.addons?.length > 0
            ? `<div class="muted">+ ${item.addons.map((addon: any) => addon.name).join(", ")}</div>`
            : "";

        const note = item.note ? `<div class="note">OBS: ${item.note}</div>` : "";

        return `
          <div class="item">
            <div class="item-title">${item.quantity || 1}x ${item.name}</div>
            ${addons}
            ${note}
          </div>
        `;
      })
      .join("");

    const address =
      order.delivery_type === "Retirada"
        ? "RETIRADA NO BALCÃO"
        : `${order.address?.street || ""}, ${order.address?.number || ""}<br/>
           ${order.address?.neighborhood || ""}<br/>
           CEP: ${order.address?.cep || "Não informado"}`;

    return `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Pedido After Burger</title>
          <style>
            @page {
              size: 80mm auto;
              margin: 0;
            }

            html, body {
              width: 80mm;
              margin: 0;
              padding: 0;
              overflow: hidden;
              height: auto;
              font-family: Arial, sans-serif;
              color: #000;
              background: #fff;
            }

            .ticket {
              width: 76mm;
              padding: 3mm;
            }

            .center { text-align: center; }
            .brand { font-size: 18px; font-weight: 900; }
            .sub { font-size: 10px; margin-top: 2px; }
            .divider { border-top: 1px dashed #000; margin: 8px 0; }
            .row { display: flex; justify-content: space-between; font-size: 12px; margin: 3px 0; }
            .label { font-weight: 900; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
            .item { padding: 5px 0; border-bottom: 1px dashed #999; }
            .item-title { font-size: 14px; font-weight: 900; }
            .muted { font-size: 11px; margin-top: 2px; }
            .note { margin-top: 4px; padding: 4px; border: 1px solid #000; font-size: 11px; font-weight: 900; }
            .total { font-size: 17px; font-weight: 900; }

            @media print {
              html, body {
                width: 80mm;
                height: auto;
                overflow: hidden;
              }
            }
          </style>
        </head>
        <body>
          <div class="ticket">
            <div class="center">
              <div class="brand">AFTER BURGER</div>
              <div class="sub">${new Date(order.created_at || Date.now()).toLocaleString("pt-BR")}</div>
            </div>

            <div class="divider"></div>

            <div class="row"><strong>Pedido</strong><strong>#${String(order.id || "").slice(0, 8)}</strong></div>
            <div class="row"><span>Tipo</span><strong>${order.delivery_type || "Entrega"}</strong></div>
            <div class="row"><span>Pagamento</span><strong>${order.payment?.method || "Não informado"}</strong></div>

            <div class="divider"></div>

            <div class="label">Cliente</div>
            <div>${order.customer_name || "Não informado"}</div>
            <div>${order.customer_phone || ""}</div>

            <div class="divider"></div>

            <div class="label">Itens</div>
            ${itemsHtml}

            <div class="divider"></div>

            <div class="label">Entrega</div>
            <div>${address}</div>

            <div class="divider"></div>

            <div class="row"><span>Subtotal</span><strong>R$ ${Number(order.subtotal || 0).toFixed(2).replace(".", ",")}</strong></div>
            <div class="row"><span>Entrega</span><strong>R$ ${Number(order.delivery_fee || 0).toFixed(2).replace(".", ",")}</strong></div>
            <div class="row total"><span>Total</span><span>R$ ${Number(order.total || 0).toFixed(2).replace(".", ",")}</span></div>

            <div class="divider"></div>
            <div class="center sub">Obrigado pelo pedido!</div>
          </div>
        </body>
      </html>
    `;
  }

  async function printOrder(order: any) {
    try {
      if (qzConnected || (window as any).qz?.websocket?.isActive?.()) {
        await printOrderWithQz(order);
        return;
      }
    } catch (error) {
      console.error("Erro ao imprimir pelo QZ Tray:", error);
      setQzConnected(false);
    }

    const printWindow = window.open("", "_blank", "width=420,height=720");

    if (!printWindow) {
      alert("O navegador bloqueou a impressão. Libere pop-ups para o painel admin.");
      return;
    }

    printWindow.document.open();
    printWindow.document.write(buildKitchenTicket(order));
    printWindow.document.close();

    printWindow.focus();

    setTimeout(() => {
      printWindow.print();
      setTimeout(() => {
        printWindow.close();
      }, 500);
    }, 300);
  }

function notifyNewOrder(order?: any) {
    playNewOrderSound();
    setNewOrderFlash(true);
    setActiveTab("pedidos");

    if (autoPrintEnabled && order) {
      window.setTimeout(async () => {
        await printOrder(order);
      }, 450);
    }

    window.setTimeout(() => {
      setNewOrderFlash(false);
    }, 3000);
  }

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    loadQzScript()
      .then(() => {
        console.log("QZ script carregado:", (window as any).qz);
      })
      .catch((error) => {
        console.warn("QZ script ainda não carregou:", error);
      });
  }, []);

  async function checkAuth() {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      router.push("/login");
      return;
    }

    await Promise.all([loadOrders(), loadProducts(), loadAddons(), loadProductAddons(), loadStoreSettings(), loadDeliverySettings()]);
  }

  async function loadOrders(options?: { detectNew?: boolean }) {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setLoading(false);
      return;
    }

    const nextOrders = data || [];
    const nextIds = new Set(nextOrders.map((order: any) => String(order.id)));

    if (options?.detectNew && ordersInitializedRef.current) {
      const hasNewOrder = nextOrders.some(
        (order: any) => !knownOrderIdsRef.current.has(String(order.id))
      );

      if (hasNewOrder) {
        notifyNewOrder();
      }
    }

    knownOrderIdsRef.current = nextIds;
    ordersInitializedRef.current = true;

    setOrders(nextOrders);
    setLoading(false);
  }

  async function loadProducts() {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("id", { ascending: true });

    if (error) {
      console.error(error);
      return;
    }

    setProducts(data || []);
  }

  async function loadAddons() {
    const { data, error } = await supabase
      .from("addons")
      .select("*")
      .order("name", { ascending: true });

    if (error) {
      console.error(error);
      return;
    }

    setAddonsList(data || []);
  }

  async function loadProductAddons() {
    const { data, error } = await supabase
      .from("product_addons")
      .select("*");

    if (error) {
      console.error(error);
      return;
    }

    setProductAddons(data || []);
  }

  async function loadStoreSettings() {
    const { data, error } = await supabase
      .from("store_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      console.error(error);
      return;
    }

    if (!data) {
      const initialSettings = {
        id: 1,
        store_open: true,
        pause_orders: false,
        pause_message:
          "Muitos pedidos no momento, tente novamente em alguns minutos.",
      };

      const { error: insertError } = await supabase
        .from("store_settings")
        .insert(initialSettings);

      if (insertError) {
        console.error(insertError);
        return;
      }

      setStoreOpen(initialSettings.store_open);
      setPauseOrders(initialSettings.pause_orders);
      setPauseMessage(initialSettings.pause_message);
      return;
    }

    setStoreOpen(data.store_open ?? true);
    setPauseOrders(data.pause_orders ?? false);
    setPauseMessage(
      data.pause_message ||
        "Muitos pedidos no momento, tente novamente em alguns minutos."
    );
  }

  async function updateStoreSettings(payload: any) {
    const nextSettings = {
      id: 1,
      store_open:
        payload.store_open !== undefined ? payload.store_open : storeOpen,
      pause_orders:
        payload.pause_orders !== undefined ? payload.pause_orders : pauseOrders,
      pause_message:
        payload.pause_message !== undefined ? payload.pause_message : pauseMessage,
    };

    const previousSettings = {
      store_open: storeOpen,
      pause_orders: pauseOrders,
      pause_message: pauseMessage,
    };

    setStoreOpen(nextSettings.store_open);
    setPauseOrders(nextSettings.pause_orders);
    setPauseMessage(nextSettings.pause_message);

    const { error } = await supabase
      .from("store_settings")
      .upsert(nextSettings, { onConflict: "id" });

    if (error) {
      console.error(error);

      setStoreOpen(previousSettings.store_open);
      setPauseOrders(previousSettings.pause_orders);
      setPauseMessage(previousSettings.pause_message);

      alert("Erro ao atualizar configurações.");
      return;
    }

    await loadStoreSettings();
  }

  async function loadDeliverySettings() {
    const { data, error } = await supabase
      .from("delivery_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      console.error(error);
      return;
    }

    if (!data) {
      const initialSettings = {
        id: 1,
        delivery_enabled: true,
        base_fee: 5.99,
        per_km_fee: 1.5,
        max_distance_km: 10,
        out_of_area_message:
          "Seu endereço está fora do nosso raio de entrega no momento. Chame no WhatsApp para verificarmos uma exceção.",
      };

      const { error: insertError } = await supabase
        .from("delivery_settings")
        .insert(initialSettings);

      if (insertError) {
        console.error(insertError);
        return;
      }

      setDeliveryEnabled(initialSettings.delivery_enabled);
      setDeliveryBaseFee(String(initialSettings.base_fee));
      setDeliveryPerKmFee(String(initialSettings.per_km_fee));
      setDeliveryMaxKm(String(initialSettings.max_distance_km));
      setDeliveryOutMessage(initialSettings.out_of_area_message);
      return;
    }

    setDeliveryEnabled(data.delivery_enabled ?? true);
    setDeliveryBaseFee(String(data.base_fee ?? 5.99));
    setDeliveryPerKmFee(String(data.per_km_fee ?? 1.5));
    setDeliveryMaxKm(String(data.max_distance_km ?? 10));
    setDeliveryOutMessage(
      data.out_of_area_message ||
        "Seu endereço está fora do nosso raio de entrega no momento. Chame no WhatsApp para verificarmos uma exceção."
    );
  }

  async function updateDeliverySettings(payload?: any) {
    const nextSettings = {
      id: 1,
      delivery_enabled:
        payload?.delivery_enabled !== undefined
          ? payload.delivery_enabled
          : deliveryEnabled,
      base_fee:
        payload?.base_fee !== undefined
          ? Number(payload.base_fee)
          : Number(deliveryBaseFee),
      per_km_fee:
        payload?.per_km_fee !== undefined
          ? Number(payload.per_km_fee)
          : Number(deliveryPerKmFee),
      max_distance_km:
        payload?.max_distance_km !== undefined
          ? Number(payload.max_distance_km)
          : Number(deliveryMaxKm),
      out_of_area_message:
        payload?.out_of_area_message !== undefined
          ? payload.out_of_area_message
          : deliveryOutMessage,
    };

    const previousSettings = {
      deliveryEnabled,
      deliveryBaseFee,
      deliveryPerKmFee,
      deliveryMaxKm,
      deliveryOutMessage,
    };

    setDeliveryEnabled(nextSettings.delivery_enabled);
    setDeliveryBaseFee(String(nextSettings.base_fee));
    setDeliveryPerKmFee(String(nextSettings.per_km_fee));
    setDeliveryMaxKm(String(nextSettings.max_distance_km));
    setDeliveryOutMessage(nextSettings.out_of_area_message);

    const { error } = await supabase
      .from("delivery_settings")
      .upsert(nextSettings, { onConflict: "id" });

    if (error) {
      console.error(error);

      setDeliveryEnabled(previousSettings.deliveryEnabled);
      setDeliveryBaseFee(previousSettings.deliveryBaseFee);
      setDeliveryPerKmFee(previousSettings.deliveryPerKmFee);
      setDeliveryMaxKm(previousSettings.deliveryMaxKm);
      setDeliveryOutMessage(previousSettings.deliveryOutMessage);

      alert("Erro ao salvar configurações de entrega. Confira a tabela delivery_settings.");
      return;
    }

    await loadDeliverySettings();
  }

  async function updateStatus(id: string, status: string) {
    setUpdatingId(id);

    const { error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", id);

    setUpdatingId(null);

    if (error) {
      console.error(error);
      alert("Erro ao atualizar status do pedido.");
      return;
    }

    setOrders((prev) =>
      prev.map((order) => (order.id === id ? { ...order, status } : order))
    );

    loadOrders();
  }

  async function cancelOrder() {
    if (!cancelingOrder) return;

    const note = cancelReason.trim()
      ? `Cancelado: ${cancelReason.trim()}`
      : "Cancelado pelo admin";

    const { error } = await supabase
      .from("orders")
      .update({
        status: "cancelado",
        admin_note: note,
      })
      .eq("id", cancelingOrder.id);

    if (error) {
      console.error(error);
      alert("Erro ao cancelar pedido.");
      return;
    }

    setCancelingOrder(null);
    setCancelReason("");
    loadOrders();
  }

  async function uploadProductImage(file: File) {
    try {
      setIsUploadingImage(true);

      const fileExt = file.name.split(".").pop();
      const fileName = `${Date.now()}-${Math.random()
        .toString(36)
        .substring(2)}.${fileExt}`;

      const filePath = `products/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(filePath, file);

      if (uploadError) {
        console.error(uploadError);
        alert("Erro ao enviar imagem.");
        return;
      }

      const { data } = supabase.storage
        .from("product-images")
        .getPublicUrl(filePath);

      if (!data?.publicUrl) {
        alert("Erro ao gerar URL da imagem.");
        return;
      }

      setEditingProduct((prev: any) => ({
        ...prev,
        image: data.publicUrl,
      }));
    } finally {
      setIsUploadingImage(false);
    }
  }

  async function saveProduct() {
    if (!editingProduct) return;

    const payload = {
      name: editingProduct.name,
      description: editingProduct.description,
      price: Number(editingProduct.price),
      image: editingProduct.image,
      category: editingProduct.category,
      active: editingProduct.active ?? true,
      featured: editingProduct.featured ?? false,
    };

    const response = editingProduct.id
      ? await supabase.from("products").update(payload).eq("id", editingProduct.id)
      : await supabase.from("products").insert(payload);

    if (response.error) {
      console.error(response.error);
      alert("Erro ao salvar produto.");
      return;
    }

    setProductModalOpen(false);
    setEditingProduct(null);
    loadProducts();
  }

  async function toggleProductActive(product: any) {
    const { error } = await supabase
      .from("products")
      .update({
        active: !product.active,
      })
      .eq("id", product.id);

    if (error) {
      console.error(error);
      alert("Erro ao atualizar produto.");
      return;
    }

    loadProducts();
  }

  async function saveAddon(addon: any) {
    const payload = {
      name: addon.name,
      price: Number(addon.price || 0),
      active: addon.active ?? true,
    };

    if (!payload.name?.trim()) {
      alert("Informe o nome do adicional.");
      return;
    }

    const response = addon.id
      ? await supabase.from("addons").update(payload).eq("id", addon.id)
      : await supabase.from("addons").insert(payload);

    if (response.error) {
      console.error(response.error);
      alert("Erro ao salvar adicional.");
      return;
    }

    setEditingAddon(null);
    await loadAddons();
  }

  async function toggleAddonActive(addon: any) {
    const { error } = await supabase
      .from("addons")
      .update({ active: !addon.active })
      .eq("id", addon.id);

    if (error) {
      console.error(error);
      alert("Erro ao atualizar adicional.");
      return;
    }

    await loadAddons();
  }

  async function deleteAddon(addon: any) {
    const confirmed = window.confirm(
      `Arquivar o adicional "${addon.name}"? Ele deixará de aparecer para novos pedidos.`
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("addons")
      .update({ active: false })
      .eq("id", addon.id);

    if (error) {
      console.error(error);
      alert("Erro ao arquivar adicional.");
      return;
    }

    await loadAddons();
  }

  async function toggleProductAddon(productId: any, addonId: any) {
    const existing = productAddons.find(
      (item: any) =>
        String(item.product_id) === String(productId) &&
        String(item.addon_id) === String(addonId)
    );

    if (existing) {
      const { error } = await supabase
        .from("product_addons")
        .delete()
        .eq("id", existing.id);

      if (error) {
        console.error(error);
        alert("Erro ao remover adicional do produto.");
        return;
      }
    } else {
      const { error } = await supabase.from("product_addons").insert({
        product_id: productId,
        addon_id: addonId,
      });

      if (error) {
        console.error(error);
        alert("Erro ao liberar adicional para este produto.");
        return;
      }
    }

    await loadProductAddons();
  }

  async function logout() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  function openWhatsApp(order: any) {
    const phone = String(order.customer_phone || "").replace(/\D/g, "");
    const finalPhone = phone.startsWith("55") ? phone : `55${phone}`;

    if (!phone) {
      alert("Telefone do cliente não informado.");
      return;
    }

    window.open(`https://wa.me/${finalPhone}`, "_blank");
  }

  async function copyAddress(order: any) {
    const address = getAddressText(order);

    await navigator.clipboard.writeText(address);
    alert("Endereço copiado.");
  }

  function exportOrdersCsv(list: any[]) {
    const rows = [
      [
        "Data",
        "Cliente",
        "Telefone",
        "Status",
        "Tipo",
        "Bairro",
        "Endereço",
        "Pagamento",
        "Total",
      ],
      ...list.map((order) => [
        formatDate(order.created_at),
        order.customer_name,
        order.customer_phone,
        getStatusConfig(order.status).label,
        order.delivery_type,
        order.address?.neighborhood || "",
        getAddressText(order),
        order.payment?.method || "",
        Number(order.total || 0).toFixed(2).replace(".", ","),
      ]),
    ];

    const csv = rows
      .map((row) => row.map((cell) => sanitizeCsv(cell)).join(";"))
      .join("\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `after-burger-pedidos-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    link.click();

    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    checkAuth();

    const ordersChannel = supabase
      .channel("orders-realtime-admin")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const newOrder: any = payload.new;

            if (
              newOrder?.id &&
              !knownOrderIdsRef.current.has(String(newOrder.id))
            ) {
              knownOrderIdsRef.current.add(String(newOrder.id));
              setOrders((prev) => [newOrder, ...prev]);
              notifyNewOrder(newOrder);
              return;
            }
          }

          loadOrders();
        }
      )
      .subscribe();

    const productsChannel = supabase
      .channel("products-admin-realtime")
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

    const addonsChannel = supabase
      .channel("addons-admin-realtime")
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
      .channel("product-addons-admin-realtime")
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

    const settingsChannel = supabase
      .channel("store-settings-admin")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "store_settings",
        },
        () => {
          loadStoreSettings();
        }
      )
      .subscribe();

    const deliverySettingsChannel = supabase
      .channel("delivery-settings-admin")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "delivery_settings",
        },
        () => {
          loadDeliverySettings();
        }
      )
      .subscribe();

    const interval = window.setInterval(() => {
      loadOrders({ detectNew: true });
    }, 5000);

    const clock = window.setInterval(() => {
      setOrders((prev) => [...prev]);
    }, 60000);

    return () => {
      window.clearInterval(interval);
      window.clearInterval(clock);
      supabase.removeChannel(ordersChannel);
      supabase.removeChannel(productsChannel);
      supabase.removeChannel(addonsChannel);
      supabase.removeChannel(productAddonsChannel);
      supabase.removeChannel(settingsChannel);
      supabase.removeChannel(deliverySettingsChannel);
    };
  }, []);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-black text-white">
        <div className="text-center">
          <h1 className="text-4xl font-black text-[#ff006e]">AFTER BURGER</h1>
          <p className="mt-3 text-zinc-400">Carregando painel...</p>
        </div>
      </main>
    );
  }

  const tabs = [
    { id: "dashboard", label: "Dashboard", icon: "▣" },
    { id: "pedidos", label: "Pedidos", icon: "▤", count: stats.active },
    { id: "produtos", label: "Produtos", icon: "▥" },
    { id: "loja", label: "Loja", icon: "●" },
    { id: "entrega", label: "Entrega", icon: "◇" },
    { id: "relatorios", label: "Relatórios", icon: "◷" },
    { id: "historico", label: "Histórico", icon: "▦" },
  ] as const;

  return (
    <main className="min-h-screen bg-[#050506] text-white">
      {newOrderFlash && (
        <div className="fixed left-1/2 top-4 z-[300] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 rounded-3xl border border-[#C8FF00]/40 bg-[#C8FF00]/15 px-5 py-4 text-[#C8FF00] shadow-[0_0_45px_rgba(200,255,0,.18)] backdrop-blur-2xl">
          <p className="text-lg font-black">🔔 Novo pedido recebido!</p>
          <p className="text-sm text-zinc-300">Abrindo fila de pedidos.</p>
        </div>
      )}

      <aside className="fixed inset-y-0 left-0 z-50 hidden w-72 border-r border-white/10 bg-[#0B0B0F]/95 p-5 backdrop-blur-2xl lg:block">
        <div className="mb-8">
          <h1 className="text-4xl font-black leading-none text-[#ff006e]">
            AFTER
          </h1>
          <p className="text-sm font-black uppercase tracking-[0.35em] text-[#C8FF00]">
            Admin
          </p>
        </div>

        <nav className="space-y-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`flex w-full items-center justify-between rounded-2xl px-4 py-4 text-left font-black transition ${
                activeTab === tab.id
                  ? "bg-[#ff006e] text-white shadow-[0_0_28px_rgba(255,0,110,.25)]"
                  : "text-zinc-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <span>
                <span className="mr-3">{tab.icon}</span>
                {tab.label}
              </span>

              {"count" in tab && tab.count > 0 && (
                <span className="rounded-full bg-black/35 px-2 py-1 text-xs">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="absolute bottom-5 left-5 right-5 space-y-3">
          <button
            onClick={toggleSound}
            className={`w-full rounded-2xl px-4 py-4 font-black transition ${
              soundEnabled
                ? "bg-[#C8FF00] text-black"
                : "border border-white/10 bg-white/5 text-zinc-300"
            }`}
          >
            {soundEnabled ? "Som ON" : "Ativar som"}
          </button>

          <button
            onClick={logout}
            className="w-full rounded-2xl bg-red-500 px-4 py-4 font-black text-white"
          >
            Sair
          </button>
        </div>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#050506]/82 p-4 backdrop-blur-2xl lg:hidden">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-2xl font-black text-[#ff006e]">AFTER ADMIN</p>
              <p className="text-xs text-zinc-500">Painel operacional</p>
            </div>

            <button
              onClick={toggleSound}
              className={`rounded-xl px-3 py-2 text-xs font-black ${
                soundEnabled ? "bg-[#C8FF00] text-black" : "bg-white/10"
              }`}
            >
              {soundEnabled ? "Som ON" : "Som"}
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AdminTab)}
                className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-black ${
                  activeTab === tab.id
                    ? "bg-[#ff006e] text-white"
                    : "bg-white/5 text-zinc-400"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        <section className="mx-auto max-w-7xl p-4 md:p-6">
          {activeTab === "dashboard" && (
            <DashboardView
              stats={stats}
              storeOpen={storeOpen}
              pauseOrders={pauseOrders}
              productRanking={productRanking}
              neighborhoodRanking={neighborhoodRanking}
              paymentRanking={paymentRanking}
              activeOrders={activeOrders}
              setActiveTab={setActiveTab}
            />
          )}

          {activeTab === "pedidos" && (
            <OrdersView
              orders={filteredActiveOrders}
              query={query}
              setQuery={setQuery}
              updateStatus={updateStatus}
              updatingId={updatingId}
              setCancelingOrder={setCancelingOrder}
              openWhatsApp={openWhatsApp}
              copyAddress={copyAddress}
              printOrder={printOrder}
            />
          )}

          {activeTab === "produtos" && (
            <ProductsView
              products={filteredProducts}
              productQuery={productQuery}
              setProductQuery={setProductQuery}
              setEditingProduct={setEditingProduct}
              setProductModalOpen={setProductModalOpen}
              toggleProductActive={toggleProductActive}
              addonsList={addonsList}
              productAddons={productAddons}
              setEditingAddon={setEditingAddon}
              toggleAddonActive={toggleAddonActive}
              deleteAddon={deleteAddon}
              toggleProductAddon={toggleProductAddon}
            />
          )}

          {activeTab === "loja" && (
            <StoreView
              storeOpen={storeOpen}
              pauseOrders={pauseOrders}
              pauseMessage={pauseMessage}
              setPauseMessage={setPauseMessage}
              updateStoreSettings={updateStoreSettings}
              soundEnabled={soundEnabled}
              toggleSound={toggleSound}
              autoPrintEnabled={autoPrintEnabled}
              setAutoPrintEnabled={setAutoPrintEnabled}
              qzConnected={qzConnected}
              qzPrinterName={qzPrinterName}
              connectQzTray={connectQzTray}
            />
          )}

          {activeTab === "entrega" && (
            <DeliveryView
              deliveryEnabled={deliveryEnabled}
              deliveryBaseFee={deliveryBaseFee}
              setDeliveryBaseFee={setDeliveryBaseFee}
              deliveryPerKmFee={deliveryPerKmFee}
              setDeliveryPerKmFee={setDeliveryPerKmFee}
              deliveryMaxKm={deliveryMaxKm}
              setDeliveryMaxKm={setDeliveryMaxKm}
              deliveryOutMessage={deliveryOutMessage}
              setDeliveryOutMessage={setDeliveryOutMessage}
              updateDeliverySettings={updateDeliverySettings}
            />
          )}

          {activeTab === "relatorios" && (
            <ReportsView
              stats={stats}
              productRanking={productRanking}
              neighborhoodRanking={neighborhoodRanking}
              paymentRanking={paymentRanking}
              todayOrders={todayOrders}
              exportOrdersCsv={exportOrdersCsv}
            />
          )}

          {activeTab === "historico" && (
            <HistoryView
              orders={historyOrders}
              historyFilter={historyFilter}
              setHistoryFilter={setHistoryFilter}
              exportOrdersCsv={exportOrdersCsv}
            />
          )}
        </section>
      </div>

      {editingAddon && (
        <AddonModal
          editingAddon={editingAddon}
          setEditingAddon={setEditingAddon}
          saveAddon={saveAddon}
        />
      )}

      {productModalOpen && editingProduct && (
        <ProductModal
          editingProduct={editingProduct}
          setEditingProduct={setEditingProduct}
          setProductModalOpen={setProductModalOpen}
          saveProduct={saveProduct}
          uploadProductImage={uploadProductImage}
          isUploadingImage={isUploadingImage}
        />
      )}

      {cancelingOrder && (
        <CancelModal
          order={cancelingOrder}
          cancelReason={cancelReason}
          setCancelReason={setCancelReason}
          setCancelingOrder={setCancelingOrder}
          cancelOrder={cancelOrder}
        />
      )}
    </main>
  );
}

function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h2 className="text-4xl font-black leading-none text-white md:text-5xl">
          {title}
        </h2>
        {subtitle && <p className="mt-2 text-zinc-500">{subtitle}</p>}
      </div>

      {action}
    </div>
  );
}

function MetricCard({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string | number;
  tone?: "default" | "pink" | "lime" | "yellow" | "blue" | "red";
}) {
  const tones = {
    default: "text-white",
    pink: "text-[#ff006e]",
    lime: "text-[#C8FF00]",
    yellow: "text-yellow-300",
    blue: "text-blue-300",
    red: "text-red-400",
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-[#101014] p-5">
      <p className="text-xs font-black uppercase tracking-[0.25em] text-zinc-500">
        {label}
      </p>
      <p className={`mt-3 text-4xl font-black ${tones[tone]}`}>{value}</p>
    </div>
  );
}

function DashboardView({
  stats,
  storeOpen,
  pauseOrders,
  productRanking,
  neighborhoodRanking,
  paymentRanking,
  activeOrders,
  setActiveTab,
}: any) {
  return (
    <>
      <SectionHeader
        title="Dashboard"
        subtitle="Visão rápida da operação de hoje."
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Loja"
          value={storeOpen ? (pauseOrders ? "Pausada" : "Aberta") : "Fechada"}
          tone={storeOpen ? (pauseOrders ? "yellow" : "lime") : "red"}
        />
        <MetricCard label="Pedidos ativos" value={stats.active} tone="pink" />
        <MetricCard
          label="Faturamento hoje"
          value={formatCurrency(stats.revenue)}
          tone="lime"
        />
        <MetricCard
          label="Pedidos hoje"
          value={stats.ordersToday}
          tone="yellow"
        />
        <MetricCard
          label="Ticket médio"
          value={formatCurrency(stats.ticket)}
          tone="blue"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
        <div className="rounded-3xl border border-white/10 bg-[#101014] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-2xl font-black">Fila agora</h3>
            <button
              onClick={() => setActiveTab("pedidos")}
              className="rounded-xl bg-[#ff006e] px-4 py-2 text-sm font-black"
            >
              Ver pedidos
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            {["novo", "preparando", "finalizado", "entregando"].map(
              (status) => (
                <div key={status} className="rounded-2xl bg-black/25 p-4">
                  <p className="text-xs font-black uppercase tracking-widest text-zinc-500">
                    {getStatusConfig(status).shortLabel}
                  </p>
                  <p className="mt-2 text-4xl font-black text-white">
                    {
                      activeOrders.filter(
                        (order: any) => normalizeStatus(order.status) === status
                      ).length
                    }
                  </p>
                </div>
              )
            )}
          </div>
        </div>

        <RankingCard title="Mais vendidos hoje" items={productRanking} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <RankingCard title="Bairros fortes hoje" items={neighborhoodRanking} />
        <RankingCard title="Pagamentos hoje" items={paymentRanking} />
      </div>
    </>
  );
}

function RankingCard({ title, items }: { title: string; items: any[] }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-[#101014] p-5">
      <h3 className="mb-4 text-2xl font-black">{title}</h3>

      {items.length === 0 && (
        <p className="text-zinc-500">Ainda sem dados suficientes.</p>
      )}

      <div className="space-y-3">
        {items.slice(0, 8).map((item, index) => (
          <div
            key={`${item.name}-${index}`}
            className="flex items-center justify-between rounded-2xl bg-black/25 px-4 py-3"
          >
            <div>
              <p className="font-black text-white">{item.name}</p>
              {item.total !== undefined && (
                <p className="text-sm text-zinc-500">
                  {formatCurrency(item.total)}
                </p>
              )}
            </div>

            <span className="rounded-xl bg-[#C8FF00]/10 px-3 py-1 font-black text-[#C8FF00]">
              {item.quantity}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function OrdersView({
  orders,
  query,
  setQuery,
  updateStatus,
  updatingId,
  setCancelingOrder,
  openWhatsApp,
  copyAddress,
  printOrder,
}: any) {
  const [statusFilter, setStatusFilter] = useState("todos");
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);

  const statusCards = ["todos", "novo", "preparando", "finalizado", "entregando"];

  const visibleOrders =
    statusFilter === "todos"
      ? orders
      : orders.filter((order: any) => normalizeStatus(order.status) === statusFilter);

  function getNextStatus(status: string) {
    const normalized = normalizeStatus(status);

    if (normalized === "novo") return "preparando";
    if (normalized === "preparando") return "finalizado";
    if (normalized === "finalizado") return "entregando";
    if (normalized === "entregando") return "entregue";

    return "novo";
  }

  return (
    <>
      <SectionHeader
        title="Pedidos"
        subtitle="Cards compactos para operação rápida."
        action={
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar cliente, bairro ou item..."
            className="w-full rounded-2xl border border-white/10 bg-[#101014] px-4 py-4 text-white outline-none md:w-96"
          />
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        {statusCards.map((status) => {
          const count =
            status === "todos"
              ? orders.length
              : orders.filter(
                  (order: any) => normalizeStatus(order.status) === status
                ).length;

          const config =
            status === "todos"
              ? {
                  label: "Todos",
                  badgeClass: "bg-white/10 text-white border-white/10",
                }
              : getStatusConfig(status);

          return (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`rounded-2xl border p-4 text-left transition ${
                statusFilter === status
                  ? "border-[#ff006e] bg-[#ff006e]/15"
                  : "border-white/10 bg-[#101014] hover:bg-white/5"
              }`}
            >
              <p className="text-xs font-black uppercase tracking-widest text-zinc-500">
                {config.label}
              </p>
              <p className="mt-2 text-4xl font-black text-white">{count}</p>
            </button>
          );
        })}
      </div>

      {visibleOrders.length === 0 && (
        <div className="rounded-3xl border border-dashed border-white/10 bg-[#101014] p-10 text-center text-zinc-500">
          Nenhum pedido nesta etapa.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {visibleOrders.map((order: any) => (
          <CompactOrderCard
            key={order.id}
            order={order}
            updateStatus={updateStatus}
            updatingId={updatingId}
            setCancelingOrder={setCancelingOrder}
            openWhatsApp={openWhatsApp}
            copyAddress={copyAddress}
            printOrder={printOrder}
            setSelectedOrder={setSelectedOrder}
            nextStatus={getNextStatus(order.status)}
          />
        ))}
      </div>

      {selectedOrder && (
        <OrderDetailsModal
          order={selectedOrder}
          setSelectedOrder={setSelectedOrder}
          updateStatus={updateStatus}
          updatingId={updatingId}
          setCancelingOrder={setCancelingOrder}
          openWhatsApp={openWhatsApp}
          copyAddress={copyAddress}
          printOrder={printOrder}
        />
      )}
    </>
  );
}

function CompactOrderCard({
  order,
  updateStatus,
  updatingId,
  setCancelingOrder,
  openWhatsApp,
  copyAddress,
  printOrder,
  setSelectedOrder,
  nextStatus,
}: any) {
  const status = getStatusConfig(order.status);
  const minutes = getMinutesSince(order.created_at);
  const delayClass = getDelayClass(minutes, order.status);
  const next = getStatusConfig(nextStatus);

  return (
    <div className={`rounded-3xl border bg-[#111114] p-4 ${delayClass}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xl font-black text-white">
            {order.customer_name || "Cliente"}
          </p>
          <p className="text-sm text-zinc-500">{formatDate(order.created_at)}</p>
        </div>

        <span className={`rounded-xl border px-3 py-1 text-xs font-black ${status.badgeClass}`}>
          {status.shortLabel}
        </span>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-black/25 p-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
            Tempo
          </p>
          <p
            className={`text-2xl font-black ${
              minutes >= 55
                ? "text-red-400"
                : minutes >= 35
                ? "text-yellow-300"
                : "text-[#C8FF00]"
            }`}
          >
            {minutes}m
          </p>
        </div>

        <div className="rounded-2xl bg-black/25 p-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
            Total
          </p>
          <p className="text-2xl font-black text-[#C8FF00]">
            {formatCurrency(order.total)}
          </p>
        </div>

        <div className="rounded-2xl bg-black/25 p-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
            Tipo
          </p>
          <p className="truncate text-sm font-black text-white">
            {order.delivery_type || "Entrega"}
          </p>
        </div>
      </div>

      <div className="mb-4 rounded-2xl bg-black/20 p-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
          Bairro / Endereço
        </p>
        <p className="mt-1 line-clamp-2 text-sm text-zinc-300">
          {getAddressText(order)}
        </p>
      </div>

      <div className="mb-4 rounded-2xl bg-black/20 p-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
          Pedido
        </p>
        <div className="mt-2 space-y-2">
          {(order.items || []).slice(0, 3).map((item: any, index: number) => (
            <div key={index} className="text-sm text-zinc-300">
              <p className="font-black text-white">
                {item.quantity}x {item.name}
              </p>

              {item.addons?.length > 0 && (
                <p className="mt-1 text-xs text-[#C8FF00]">
                  + {item.addons.map((addon: any) => addon.name).join(", ")}
                </p>
              )}

              {item.note && (
                <p className="mt-1 text-xs text-yellow-300">
                  Obs: {item.note}
                </p>
              )}
            </div>
          ))}

          {(order.items || []).length > 3 && (
            <p className="text-xs font-black text-zinc-500">
              + {(order.items || []).length - 3} item(ns). Abra detalhes.
            </p>
          )}
        </div>
      </div>

      <button
        onClick={() => updateStatus(order.id, nextStatus)}
        disabled={updatingId === order.id || normalizeStatus(order.status) === "entregue"}
        className="mb-3 w-full rounded-2xl bg-[#ff006e] py-4 font-black text-white disabled:opacity-40"
      >
        Avançar para {next.shortLabel}
      </button>

      <div className="grid grid-cols-4 gap-2">
        <button
          onClick={() => openWhatsApp(order)}
          className="rounded-xl bg-[#25D366] px-3 py-3 text-xs font-black text-black"
        >
          Whats
        </button>

        <button
          onClick={() => printOrder(order)}
          className="rounded-xl border border-[#C8FF00]/25 bg-[#C8FF00]/10 px-3 py-3 text-xs font-black text-[#C8FF00]"
        >
          Print
        </button>

        <button
          onClick={() => setSelectedOrder(order)}
          className="rounded-xl border border-white/10 px-3 py-3 text-xs font-black text-zinc-300"
        >
          Detalhes
        </button>

        <button
          onClick={() => setCancelingOrder(order)}
          className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-3 text-xs font-black text-red-300"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

function OrderDetailsModal({
  order,
  setSelectedOrder,
  updateStatus,
  updatingId,
  setCancelingOrder,
  openWhatsApp,
  copyAddress,
  printOrder,
}: any) {
  return (
    <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/80 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-white/10 bg-[#09090c] p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-4xl font-black text-white">
              {order.customer_name || "Cliente"}
            </h2>
            <p className="mt-1 text-zinc-500">
              {formatDate(order.created_at)} • {getStatusConfig(order.status).label}
            </p>
          </div>

          <button onClick={() => setSelectedOrder(null)} className="text-zinc-500">
            ✕
          </button>
        </div>

        <OrderCard
          order={order}
          updateStatus={updateStatus}
          updatingId={updatingId}
          setCancelingOrder={setCancelingOrder}
          openWhatsApp={openWhatsApp}
          copyAddress={copyAddress}
        />
      </div>
    </div>
  );
}

function OrderCard({
  order,
  updateStatus,
  updatingId,
  setCancelingOrder,
  openWhatsApp,
  copyAddress,
}: any) {
  const statusIndex = getStatusIndex(order.status);
  const minutes = getMinutesSince(order.created_at);
  const delayClass = getDelayClass(minutes, order.status);

  return (
    <div className={`rounded-3xl border bg-[#111114] p-4 ${delayClass}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-xl font-black text-[#ff006e]">
            {order.customer_name || "Cliente"}
          </p>
          <p className="text-sm text-zinc-500">{formatDate(order.created_at)}</p>
        </div>

        <span
          className={`rounded-xl px-3 py-1 text-xs font-black ${
            minutes >= 55
              ? "bg-red-500/15 text-red-300"
              : minutes >= 35
              ? "bg-yellow-400/15 text-yellow-300"
              : "bg-[#C8FF00]/10 text-[#C8FF00]"
          }`}
        >
          {minutes} min
        </span>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-black text-zinc-300">
          {order.delivery_type || "Entrega"}
        </span>
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-black text-zinc-300">
          {order.payment?.method || "Pagamento"}
        </span>
        {Number(order.total || 0) >= 70 && (
          <span className="rounded-full bg-[#C8FF00]/10 px-3 py-1 text-xs font-black text-[#C8FF00]">
            Pedido grande
          </span>
        )}
      </div>

      <div className="space-y-2">
        {(order.items || []).map((item: any, index: number) => (
          <div key={index} className="rounded-2xl bg-black/25 p-3">
            <div className="flex justify-between gap-2">
              <p className="font-black">
                {item.quantity}x {item.name}
              </p>
              <p className="font-black text-[#C8FF00]">
                {formatCurrency(item.finalPrice)}
              </p>
            </div>

            {item.addons?.length > 0 && (
              <p className="mt-1 text-xs text-zinc-500">
                + {item.addons.map((addon: any) => addon.name).join(", ")}
              </p>
            )}

            {item.note && (
              <p className="mt-1 text-xs text-zinc-500">Obs: {item.note}</p>
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-2xl bg-black/20 p-3">
        <p className="text-xs font-black uppercase tracking-widest text-zinc-500">
          Endereço
        </p>
        <p className="mt-1 text-sm text-zinc-300">{getAddressText(order)}</p>
        {order.address?.complement && (
          <p className="text-sm text-zinc-500">{order.address.complement}</p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
        <span className="text-zinc-500">Total</span>
        <span className="text-3xl font-black text-[#C8FF00]">
          {formatCurrency(order.total)}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          onClick={() => openWhatsApp(order)}
          className="rounded-xl bg-[#25D366] px-3 py-3 text-sm font-black text-black"
        >
          WhatsApp
        </button>

        <button
          onClick={() => copyAddress(order)}
          className="rounded-xl border border-white/10 px-3 py-3 text-sm font-black text-zinc-300"
        >
          Copiar endereço
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {STATUS_FLOW.filter((step) => step.value !== "cancelado").map(
          (step, index) => {
            const current = normalizeStatus(order.status) === step.value;
            const past = index < statusIndex;

            return (
              <button
                key={step.value}
                onClick={() => updateStatus(order.id, step.value)}
                disabled={updatingId === order.id}
                className={`rounded-xl border px-2 py-2 text-xs font-black transition ${
                  current
                    ? `${step.buttonClass} border-white`
                    : past
                    ? "border-[#C8FF00]/20 bg-[#C8FF00]/10 text-[#C8FF00]"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {current ? `● ${step.shortLabel}` : past ? `✓ ${step.shortLabel}` : step.shortLabel}
              </button>
            );
          }
        )}
      </div>

      <button
        onClick={() => setCancelingOrder(order)}
        className="mt-3 w-full rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-3 text-sm font-black text-red-300"
      >
        Cancelar pedido
      </button>
    </div>
  );
}

function ProductsView({
  products,
  productQuery,
  setProductQuery,
  setEditingProduct,
  setProductModalOpen,
  toggleProductActive,
  addonsList,
  productAddons,
  setEditingAddon,
  toggleAddonActive,
  deleteAddon,
  toggleProductAddon,
}: any) {
  const [productsSubTab, setProductsSubTab] = useState<
    "produtos" | "adicionais" | "regras"
  >("produtos");

  const [selectedProductId, setSelectedProductId] = useState<any>(
    products?.[0]?.id || ""
  );
  const [ruleProductQuery, setRuleProductQuery] = useState("");

  const selectedProduct =
    products.find((product: any) => String(product.id) === String(selectedProductId)) ||
    products[0];

  const selectedProductAddons = productAddons.filter(
    (item: any) => String(item.product_id) === String(selectedProduct?.id)
  );

  const filteredRuleProducts = products.filter((product: any) => {
    const search = ruleProductQuery.trim().toLowerCase();

    if (!search) return true;

    return [product.name, product.category]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search);
  });

  function productHasAddon(productId: any, addonId: any) {
    return productAddons.some(
      (item: any) =>
        String(item.product_id) === String(productId) &&
        String(item.addon_id) === String(addonId)
    );
  }

  return (
    <>
      <SectionHeader
        title="Produtos"
        subtitle="Produtos, adicionais e regras de adicionais por lanche ou combo."
        action={
          <button
            onClick={() => {
              if (productsSubTab === "adicionais") {
                setEditingAddon({
                  name: "",
                  price: "",
                  active: true,
                });
                return;
              }

              setEditingProduct({
                name: "",
                description: "",
                price: "",
                image: "",
                category: "classicos",
                active: true,
                featured: false,
              });
              setProductModalOpen(true);
            }}
            className="rounded-2xl bg-[#C8FF00] px-5 py-4 font-black text-black"
          >
            {productsSubTab === "adicionais" ? "Novo adicional" : "Novo produto"}
          </button>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2 rounded-3xl border border-white/10 bg-[#101014] p-2">
        {[
          { id: "produtos", label: "Produtos" },
          { id: "adicionais", label: "Adicionais" },
          { id: "regras", label: "Regras por produto" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setProductsSubTab(tab.id as any)}
            className={`rounded-2xl px-4 py-3 text-sm font-black transition ${
              productsSubTab === tab.id
                ? "bg-[#ff006e] text-white"
                : "text-zinc-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {productsSubTab === "produtos" && (
        <>
          <input
            value={productQuery}
            onChange={(event) => setProductQuery(event.target.value)}
            placeholder="Buscar produto..."
            className="mb-5 w-full rounded-2xl border border-white/10 bg-[#101014] px-4 py-4 text-white outline-none"
          />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {products.map((product: any) => (
              <div key={product.id} className="rounded-3xl border border-white/10 bg-[#101014] p-4">
                {product.image && (
                  <img
                    src={product.image}
                    alt={product.name}
                    className="mb-4 h-44 w-full rounded-2xl object-cover"
                  />
                )}

                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-black text-white">{product.name}</h3>
                    <p className="text-sm text-zinc-500">{product.category}</p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-black ${
                      product.active
                        ? "bg-[#C8FF00]/10 text-[#C8FF00]"
                        : "bg-red-500/10 text-red-400"
                    }`}
                  >
                    {product.active ? "ATIVO" : "INATIVO"}
                  </span>
                </div>

                <p className="line-clamp-2 min-h-[40px] text-sm text-zinc-400">
                  {product.description}
                </p>

                <div className="mt-4 flex items-center justify-between">
                  <p className="text-2xl font-black text-[#ff006e]">
                    {formatCurrency(product.price)}
                  </p>

                  {product.featured && (
                    <span className="rounded-full bg-[#C8FF00]/10 px-3 py-1 text-xs font-black text-[#C8FF00]">
                      Destaque
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      setEditingProduct(product);
                      setProductModalOpen(true);
                    }}
                    className="rounded-xl border border-white/10 px-4 py-3 text-sm font-black text-white"
                  >
                    Editar
                  </button>

                  <button
                    onClick={() => toggleProductActive(product)}
                    className={`rounded-xl px-4 py-3 text-sm font-black ${
                      product.active
                        ? "bg-red-500/15 text-red-400"
                        : "bg-[#C8FF00]/15 text-[#C8FF00]"
                    }`}
                  >
                    {product.active ? "Desativar" : "Ativar"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {productsSubTab === "adicionais" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {addonsList.length === 0 && (
            <div className="rounded-3xl border border-dashed border-white/10 bg-[#101014] p-8 text-center text-zinc-500 md:col-span-2 xl:col-span-3">
              Nenhum adicional cadastrado ainda.
            </div>
          )}

          {addonsList.map((addon: any) => (
            <div key={addon.id} className="rounded-3xl border border-white/10 bg-[#101014] p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-2xl font-black text-white">{addon.name}</h3>
                  <p className="mt-1 text-3xl font-black text-[#C8FF00]">
                    {formatCurrency(addon.price)}
                  </p>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    addon.active
                      ? "bg-[#C8FF00]/10 text-[#C8FF00]"
                      : "bg-red-500/10 text-red-400"
                  }`}
                >
                  {addon.active ? "ATIVO" : "INATIVO"}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setEditingAddon(addon)}
                  className="rounded-xl border border-white/10 px-3 py-3 text-sm font-black text-white"
                >
                  Editar
                </button>

                <button
                  onClick={() => toggleAddonActive(addon)}
                  className={`rounded-xl px-3 py-3 text-sm font-black ${
                    addon.active
                      ? "bg-red-500/15 text-red-400"
                      : "bg-[#C8FF00]/15 text-[#C8FF00]"
                  }`}
                >
                  {addon.active ? "Desativar" : "Ativar"}
                </button>

                <button
                  onClick={() => deleteAddon(addon)}
                  className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-3 text-sm font-black text-red-300"
                >
                  Arquivar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {productsSubTab === "regras" && (
        <div className="grid gap-5 xl:grid-cols-[360px_1fr] xl:items-start">
          <div className="rounded-3xl border border-white/10 bg-[#101014] p-5 xl:sticky xl:top-6">
            <div className="mb-4">
              <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
                Escolha o produto
              </p>

              <input
                value={ruleProductQuery}
                onChange={(event) => setRuleProductQuery(event.target.value)}
                placeholder="Buscar produto..."
                className="mt-3 w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-4 text-white outline-none"
              />
            </div>

            <div className="max-h-[62vh] space-y-2 overflow-y-auto pr-1">
              {filteredRuleProducts.length === 0 && (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-zinc-500">
                  Nenhum produto encontrado.
                </div>
              )}

              {filteredRuleProducts.map((product: any) => {
                const count = productAddons.filter(
                  (item: any) => String(item.product_id) === String(product.id)
                ).length;

                return (
                  <button
                    key={product.id}
                    onClick={() => setSelectedProductId(product.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      String(selectedProduct?.id) === String(product.id)
                        ? "border-[#ff006e] bg-[#ff006e]/15 shadow-[0_0_24px_rgba(255,0,110,.12)]"
                        : "border-white/10 bg-black/20 hover:bg-white/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-black text-white">{product.name}</p>
                        <p className="text-xs text-zinc-500">{product.category}</p>
                      </div>

                      <span className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs font-black text-zinc-300">
                        {count}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#101014] p-5 xl:sticky xl:top-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
                  Adicionais liberados
                </p>
                <h3 className="mt-2 text-3xl font-black text-white">
                  {selectedProduct?.name || "Selecione um produto"}
                </h3>
                <p className="mt-1 text-sm text-zinc-500">
                  Marque os adicionais que podem aparecer nesse lanche ou combo.
                </p>
              </div>

              <span className="rounded-full bg-[#C8FF00]/10 px-3 py-1 text-xs font-black text-[#C8FF00]">
                {selectedProductAddons.length} liberado(s)
              </span>
            </div>

            {selectedProduct && (
              <div className="mb-5 grid gap-2 sm:grid-cols-2">
                <button
                  onClick={async () => {
                    const missingAddons = addonsList.filter(
                      (addon: any) => !productHasAddon(selectedProduct.id, addon.id)
                    );

                    for (const addon of missingAddons) {
                      await toggleProductAddon(selectedProduct.id, addon.id);
                    }
                  }}
                  className="rounded-2xl border border-[#C8FF00]/25 bg-[#C8FF00]/10 px-4 py-3 text-sm font-black text-[#C8FF00]"
                >
                  Marcar todos
                </button>

                <button
                  onClick={async () => {
                    for (const item of selectedProductAddons) {
                      await toggleProductAddon(selectedProduct.id, item.addon_id);
                    }
                  }}
                  className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm font-black text-red-300"
                >
                  Limpar todos
                </button>
              </div>
            )}

            {!selectedProduct ? (
              <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-zinc-500">
                Cadastre ou selecione um produto primeiro.
              </div>
            ) : (
              <div className="max-h-[62vh] overflow-y-auto pr-1">
                <div className="grid gap-3 md:grid-cols-2">
                  {addonsList.map((addon: any) => {
                    const enabled = productHasAddon(selectedProduct.id, addon.id);

                    return (
                      <button
                        key={addon.id}
                        onClick={() => toggleProductAddon(selectedProduct.id, addon.id)}
                        className={`rounded-2xl border p-4 text-left transition ${
                          enabled
                            ? "border-[#C8FF00]/40 bg-[#C8FF00]/10"
                            : "border-white/10 bg-black/20 hover:bg-white/5"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-black text-white">{addon.name}</p>
                            <p className="mt-1 text-sm text-zinc-500">
                              {formatCurrency(addon.price)}
                            </p>
                          </div>

                          <span
                            className={`rounded-full px-2 py-1 text-xs font-black ${
                              enabled
                                ? "bg-[#C8FF00] text-black"
                                : "bg-white/10 text-zinc-400"
                            }`}
                          >
                            {enabled ? "ON" : "OFF"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function DeliveryView({
  deliveryEnabled,
  deliveryBaseFee,
  setDeliveryBaseFee,
  deliveryPerKmFee,
  setDeliveryPerKmFee,
  deliveryMaxKm,
  setDeliveryMaxKm,
  deliveryOutMessage,
  setDeliveryOutMessage,
  updateDeliverySettings,
}: any) {
  return (
    <>
      <SectionHeader
        title="Entrega"
        subtitle="Configurações para cálculo e bloqueio de raio de entrega."
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <button
          onClick={() =>
            updateDeliverySettings({
              delivery_enabled: !deliveryEnabled,
            })
          }
          className={`rounded-3xl border p-6 text-left transition ${
            deliveryEnabled
              ? "border-[#C8FF00]/30 bg-[#C8FF00]/10"
              : "border-red-500/30 bg-red-500/10"
          }`}
        >
          <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
            Entrega
          </p>
          <p
            className={`mt-3 text-5xl font-black ${
              deliveryEnabled ? "text-[#C8FF00]" : "text-red-400"
            }`}
          >
            {deliveryEnabled ? "ATIVA" : "INATIVA"}
          </p>
          <p className="mt-2 text-zinc-500">
            Controla se o checkout aceita entrega.
          </p>
        </button>

        <div className="rounded-3xl border border-white/10 bg-[#101014] p-6">
          <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
            Raio máximo
          </p>
          <div className="mt-4 flex items-end gap-3">
            <input
              value={deliveryMaxKm}
              onChange={(event) => setDeliveryMaxKm(event.target.value)}
              inputMode="decimal"
              className="w-full rounded-2xl border border-white/10 bg-black/25 p-4 text-4xl font-black text-white outline-none"
            />
            <span className="pb-4 text-xl font-black text-zinc-500">km</span>
          </div>
          <p className="mt-3 text-sm text-zinc-500">
            Exemplo: 10 km. Acima disso, o site deve bloquear o pedido quando o cálculo por distância estiver integrado.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="rounded-3xl border border-white/10 bg-[#101014] p-6">
          <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
            Taxa base
          </p>
          <div className="mt-4 flex items-end gap-3">
            <span className="pb-4 text-xl font-black text-zinc-500">R$</span>
            <input
              value={deliveryBaseFee}
              onChange={(event) => setDeliveryBaseFee(event.target.value)}
              inputMode="decimal"
              className="w-full rounded-2xl border border-white/10 bg-black/25 p-4 text-4xl font-black text-white outline-none"
            />
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-[#101014] p-6">
          <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
            Valor por km
          </p>
          <div className="mt-4 flex items-end gap-3">
            <span className="pb-4 text-xl font-black text-zinc-500">R$</span>
            <input
              value={deliveryPerKmFee}
              onChange={(event) => setDeliveryPerKmFee(event.target.value)}
              inputMode="decimal"
              className="w-full rounded-2xl border border-white/10 bg-black/25 p-4 text-4xl font-black text-white outline-none"
            />
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-3xl border border-white/10 bg-[#101014] p-6">
        <p className="mb-2 text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
          Mensagem fora da área
        </p>

        <textarea
          value={deliveryOutMessage}
          onChange={(event) => setDeliveryOutMessage(event.target.value)}
          className="min-h-[130px] w-full rounded-2xl border border-white/10 bg-black/25 p-4 text-white outline-none"
        />

        <button
          onClick={() =>
            updateDeliverySettings({
              base_fee: deliveryBaseFee,
              per_km_fee: deliveryPerKmFee,
              max_distance_km: deliveryMaxKm,
              out_of_area_message: deliveryOutMessage,
            })
          }
          className="mt-4 rounded-2xl bg-[#ff006e] px-5 py-4 font-black text-white"
        >
          Salvar configurações de entrega
        </button>
      </div>

      <div className="mt-5 rounded-3xl border border-yellow-400/20 bg-yellow-400/10 p-5">
        <p className="font-black text-yellow-300">Observação técnica</p>
        <p className="mt-2 text-sm text-zinc-300">
          Esta aba já deixa o painel preparado para bloqueio por KM. Para o site bloquear acima de 10 km de verdade,
          ainda precisamos plugar geocodificação/rota no checkout. Enquanto isso, o sistema atual por bairro continua funcionando.
        </p>
      </div>
    </>
  );
}

function StoreView({
  storeOpen,
  pauseOrders,
  pauseMessage,
  setPauseMessage,
  updateStoreSettings,
  soundEnabled,
  toggleSound,
  autoPrintEnabled,
  setAutoPrintEnabled,
  qzConnected,
  qzPrinterName,
  connectQzTray,
}: any) {
  return (
    <>
      <SectionHeader
        title="Loja"
        subtitle="Controle operacional da After Burger."
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <button
          onClick={() => updateStoreSettings({ store_open: !storeOpen })}
          className={`rounded-3xl border p-6 text-left transition ${
            storeOpen
              ? "border-[#C8FF00]/30 bg-[#C8FF00]/10"
              : "border-red-500/30 bg-red-500/10"
          }`}
        >
          <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
            Loja
          </p>
          <p
            className={`mt-3 text-5xl font-black ${
              storeOpen ? "text-[#C8FF00]" : "text-red-400"
            }`}
          >
            {storeOpen ? "ABERTA" : "FECHADA"}
          </p>
          <p className="mt-2 text-zinc-500">Clique para alternar.</p>
        </button>

        <button
          onClick={() => updateStoreSettings({ pause_orders: !pauseOrders })}
          className={`rounded-3xl border p-6 text-left transition ${
            pauseOrders
              ? "border-yellow-400/30 bg-yellow-400/10"
              : "border-white/10 bg-[#101014]"
          }`}
        >
          <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
            Pedidos
          </p>
          <p
            className={`mt-3 text-5xl font-black ${
              pauseOrders ? "text-yellow-300" : "text-white"
            }`}
          >
            {pauseOrders ? "PAUSADOS" : "ATIVOS"}
          </p>
          <p className="mt-2 text-zinc-500">Use em horário de pico.</p>
        </button>
      </div>

      <div className="mt-5 rounded-3xl border border-white/10 bg-[#101014] p-5">
        <p className="mb-2 text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
          Mensagem de pausa
        </p>

        <textarea
          value={pauseMessage}
          onChange={(event) => setPauseMessage(event.target.value)}
          className="min-h-[120px] w-full rounded-2xl border border-white/10 bg-black/25 p-4 text-white outline-none"
        />

        <button
          onClick={() => updateStoreSettings({ pause_message: pauseMessage })}
          className="mt-3 rounded-2xl bg-[#ff006e] px-5 py-4 font-black text-white"
        >
          Salvar mensagem
        </button>
      </div>

      <div className="mt-5 rounded-3xl border border-white/10 bg-[#101014] p-5">
        <p className="mb-2 text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
          Som de novo pedido
        </p>

        <button
          onClick={toggleSound}
          className={`rounded-2xl px-5 py-4 font-black ${
            soundEnabled ? "bg-[#C8FF00] text-black" : "bg-white/10 text-white"
          }`}
        >
          {soundEnabled ? "Som ativado" : "Ativar som"}
        </button>
      </div>

      <div className="mt-5 rounded-3xl border border-white/10 bg-[#101014] p-5">
        <p className="mb-2 text-xs font-black uppercase tracking-[0.3em] text-zinc-500">
          Impressão de pedidos
        </p>

        <button
          onClick={async () => {
            if (!autoPrintEnabled) {
              if (!qzConnected) {
                const connected = await connectQzTray();

                if (!connected) return;
              }

              setAutoPrintEnabled(true);
            } else {
              setAutoPrintEnabled(false);
            }
          }}
          className={`rounded-2xl px-5 py-4 font-black ${
            autoPrintEnabled ? "bg-[#C8FF00] text-black" : "bg-white/10 text-white"
          }`}
        >
          {autoPrintEnabled ? "Auto impressão ON" : "Ativar auto impressão"}
        </button>

        <p className="mt-3 text-sm text-zinc-500">
          Ao ativar, o painel conecta no QZ Tray. Pedido novo será enviado direto para a impressora conectada.
        </p>
      </div>
    </>
  );
}

function ReportsView({
  stats,
  productRanking,
  neighborhoodRanking,
  paymentRanking,
  todayOrders,
  exportOrdersCsv,
}: any) {
  return (
    <>
      <SectionHeader
        title="Relatórios"
        subtitle="Indicadores rápidos para tomada de decisão."
        action={
          <button
            onClick={() => exportOrdersCsv(todayOrders)}
            className="rounded-2xl bg-[#C8FF00] px-5 py-4 font-black text-black"
          >
            Exportar CSV
          </button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Faturamento hoje"
          value={formatCurrency(stats.revenue)}
          tone="lime"
        />
        <MetricCard label="Pedidos hoje" value={stats.ordersToday} tone="pink" />
        <MetricCard
          label="Ticket médio"
          value={formatCurrency(stats.ticket)}
          tone="blue"
        />
        <MetricCard
          label="Produtos ativos"
          value={stats.activeProducts}
          tone="yellow"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <RankingCard title="Mais vendidos" items={productRanking} />
        <RankingCard title="Bairros" items={neighborhoodRanking} />
        <RankingCard title="Pagamentos" items={paymentRanking} />
      </div>
    </>
  );
}

function HistoryView({
  orders,
  historyFilter,
  setHistoryFilter,
  exportOrdersCsv,
}: any) {
  return (
    <>
      <SectionHeader
        title="Histórico"
        subtitle="Pedidos entregues e cancelados."
        action={
          <div className="flex flex-wrap gap-2">
            {["hoje", "semana", "todos"].map((filter) => (
              <button
                key={filter}
                onClick={() => setHistoryFilter(filter)}
                className={`rounded-xl px-4 py-3 text-sm font-black uppercase ${
                  historyFilter === filter
                    ? "bg-[#ff006e] text-white"
                    : "bg-white/5 text-zinc-400"
                }`}
              >
                {filter}
              </button>
            ))}

            <button
              onClick={() => exportOrdersCsv(orders)}
              className="rounded-xl bg-[#C8FF00] px-4 py-3 text-sm font-black text-black"
            >
              CSV
            </button>
          </div>
        }
      />

      <div className="space-y-4">
        {orders.length === 0 && (
          <div className="rounded-3xl border border-white/10 bg-[#101014] p-8 text-center text-zinc-500">
            Nenhum pedido no histórico selecionado.
          </div>
        )}

        {orders.map((order: any) => {
          const status = getStatusConfig(order.status);

          return (
            <div key={order.id} className="rounded-3xl border border-white/10 bg-[#101014] p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-xl font-black text-white">
                    {order.customer_name}
                  </p>
                  <p className="text-sm text-zinc-500">
                    {formatDate(order.created_at)} • {getAddressText(order)}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`rounded-xl border px-3 py-1 text-xs font-black ${status.badgeClass}`}>
                    {status.label}
                  </span>
                  <span className="text-2xl font-black text-[#C8FF00]">
                    {formatCurrency(order.total)}
                  </span>
                </div>
              </div>

              {order.admin_note && (
                <p className="mt-3 rounded-2xl bg-black/25 p-3 text-sm text-zinc-400">
                  {order.admin_note}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function AddonModal({
  editingAddon,
  setEditingAddon,
  saveAddon,
}: any) {
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#09090c] p-6">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-3xl font-black text-white">
            {editingAddon.id ? "Editar adicional" : "Novo adicional"}
          </h2>

          <button
            onClick={() => setEditingAddon(null)}
            className="text-zinc-500"
          >
            ✕
          </button>
        </div>

        <div className="grid gap-4">
          <input
            value={editingAddon.name}
            onChange={(event) =>
              setEditingAddon({ ...editingAddon, name: event.target.value })
            }
            placeholder="Nome do adicional"
            className="rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
          />

          <input
            value={editingAddon.price}
            onChange={(event) =>
              setEditingAddon({ ...editingAddon, price: event.target.value })
            }
            placeholder="Preço"
            inputMode="decimal"
            className="rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
          />

          <button
            onClick={() =>
              setEditingAddon({
                ...editingAddon,
                active: !(editingAddon.active ?? true),
              })
            }
            className={`rounded-2xl px-4 py-4 font-black ${
              editingAddon.active ?? true
                ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                : "bg-red-500/15 text-red-400"
            }`}
          >
            {editingAddon.active ?? true ? "Adicional ativo" : "Adicional inativo"}
          </button>

          <button
            onClick={() => saveAddon(editingAddon)}
            className="rounded-2xl bg-[#ff006e] py-4 font-black text-white"
          >
            Salvar adicional
          </button>
        </div>
      </div>
    </div>
  );
}

function ProductModal({
  editingProduct,
  setEditingProduct,
  setProductModalOpen,
  saveProduct,
  uploadProductImage,
  isUploadingImage,
}: any) {
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/10 bg-[#09090c] p-6">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-3xl font-black text-white">
            {editingProduct.id ? "Editar produto" : "Novo produto"}
          </h2>

          <button
            onClick={() => setProductModalOpen(false)}
            className="text-zinc-500"
          >
            ✕
          </button>
        </div>

        <div className="grid gap-4">
          <input
            value={editingProduct.name}
            onChange={(event) =>
              setEditingProduct({ ...editingProduct, name: event.target.value })
            }
            placeholder="Nome"
            className="rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
          />

          <textarea
            value={editingProduct.description}
            onChange={(event) =>
              setEditingProduct({
                ...editingProduct,
                description: event.target.value,
              })
            }
            placeholder="Descrição"
            className="min-h-[120px] rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
          />

          <input
            value={editingProduct.price}
            onChange={(event) =>
              setEditingProduct({ ...editingProduct, price: event.target.value })
            }
            placeholder="Preço"
            className="rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
          />

          <select
            value={editingProduct.category}
            onChange={(event) =>
              setEditingProduct({
                ...editingProduct,
                category: event.target.value,
              })
            }
            className="rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
          >
            {PRODUCT_CATEGORIES.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>

          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            {editingProduct.image && (
              <img
                src={editingProduct.image}
                alt="Preview"
                className="mb-4 h-48 w-full rounded-2xl object-cover"
              />
            )}

            <input
              value={editingProduct.image}
              onChange={(event) =>
                setEditingProduct({
                  ...editingProduct,
                  image: event.target.value,
                })
              }
              placeholder="URL da imagem"
              className="mb-3 w-full rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
            />

            <label className="flex cursor-pointer items-center justify-center rounded-2xl border border-dashed border-[#ff006e]/40 bg-[#ff006e]/10 px-5 py-6 text-center transition hover:bg-[#ff006e]/20">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  await uploadProductImage(file);
                }}
              />

              <div>
                <p className="text-lg font-black text-white">
                  {isUploadingImage ? "Enviando imagem..." : "Enviar imagem"}
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  JPG, PNG ou WEBP
                </p>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap gap-5 rounded-2xl border border-white/10 bg-black/20 p-4">
            <label className="flex items-center gap-2 text-white">
              <input
                type="checkbox"
                checked={editingProduct.active}
                onChange={(event) =>
                  setEditingProduct({
                    ...editingProduct,
                    active: event.target.checked,
                  })
                }
              />
              Ativo
            </label>

            <label className="flex items-center gap-2 text-white">
              <input
                type="checkbox"
                checked={editingProduct.featured}
                onChange={(event) =>
                  setEditingProduct({
                    ...editingProduct,
                    featured: event.target.checked,
                  })
                }
              />
              Destaque
            </label>
          </div>

          <button
            onClick={saveProduct}
            className="rounded-2xl bg-[#ff006e] py-4 text-lg font-black text-white"
          >
            Salvar produto
          </button>
        </div>
      </div>
    </div>
  );
}

function CancelModal({
  order,
  cancelReason,
  setCancelReason,
  setCancelingOrder,
  cancelOrder,
}: any) {
  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-3xl border border-red-500/25 bg-[#09090c] p-6">
        <h2 className="text-3xl font-black text-red-400">Cancelar pedido</h2>
        <p className="mt-2 text-zinc-500">
          Pedido de {order.customer_name}. Informe o motivo para registro.
        </p>

        <textarea
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
          placeholder="Ex: cliente desistiu, endereço inválido, item indisponível..."
          className="mt-5 min-h-[120px] w-full rounded-2xl border border-white/10 bg-black/30 p-4 text-white outline-none"
        />

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            onClick={() => setCancelingOrder(null)}
            className="rounded-2xl border border-white/10 py-4 font-black text-zinc-300"
          >
            Voltar
          </button>

          <button
            onClick={cancelOrder}
            className="rounded-2xl bg-red-500 py-4 font-black text-white"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
