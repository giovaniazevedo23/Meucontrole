import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, FunnelChart, Funnel, LabelList, BarChart, Bar } from 'recharts';
import logo from './assets/logo.jpg';
import './App.css';

import { collection, onSnapshot, doc, setDoc, deleteDoc, addDoc, getDocs, query, where, getDoc, updateDoc } from 'firebase/firestore';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut, verifyPasswordResetCode, confirmPasswordReset } from 'firebase/auth';
import { db, auth } from './firebase';
import emailjs from '@emailjs/browser';
import { generateDanfeHtml } from './utils/danfeTemplate';
import { fetchAllSheets, SHEET_TABS } from './utils/sheetsReader';
import { exportToExcel, exportMultipleSheetsToExcel } from './utils/excelExport';
import { exportToPdf, exportServiceOrderPdf } from './utils/pdfExport';
import * as XLSX from 'xlsx';
import {
  IconPackage,
  IconLayoutGrid,
  IconArrowLeftRight,
  IconTrendingUp,
  IconShoppingBag,
  IconBadgeDollar,
  IconClipboardList,
  IconSettings,
  IconMenu,
  IconClose,
  IconLogOut,
  IconBell,
  IconBarChart,
  IconSliders,
  IconShoppingCart,
  IconUser,
  IconSmartphone,
  IconChevronDown,
  IconEdit,
  IconCamera,
  IconAlertTriangle,
  IconLayers,
  IconLock,
  IconCheck,
  IconSparkles,
  IconArrowLeft,
  IconMessageCircle,
  IconWrench,
} from './components/Icons';
import AppInstallBanner, { isRunningInAndroidApp } from './components/AppInstallBanner';
import ResetPasswordPage from './components/ResetPasswordPage';

function SwipeDismissCard({ onDismiss, children }) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const startRef = React.useRef({ x: 0, y: 0, locked: null });

  const handleTouchStart = (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    startRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, locked: null };
    setDragging(true);
  };

  const handleTouchMove = (e) => {
    if (!dragging || !e.touches || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startRef.current.x;
    const dy = e.touches[0].clientY - startRef.current.y;
    if (startRef.current.locked === null) {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        startRef.current.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
    }
    if (startRef.current.locked === 'x') {
      setOffsetX(dx);
    }
  };

  const handleTouchEnd = () => {
    setDragging(false);
    if (startRef.current.locked === 'x' && Math.abs(offsetX) >= 85) {
      setRemoving(true);
      setOffsetX(offsetX > 0 ? 360 : -360);
      setTimeout(() => onDismiss?.(), 170);
    } else {
      setOffsetX(0);
    }
    startRef.current.locked = null;
  };

  const opacity = removing ? 0 : Math.max(0.25, 1 - Math.abs(offsetX) / 220);

  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: '14px', width: '100%', boxSizing: 'border-box' }}>
      {Math.abs(offsetX) > 12 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#fee2e2',
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            justifyContent: offsetX > 0 ? 'flex-start' : 'flex-end',
            padding: '0 1rem',
            fontSize: '0.78rem',
            fontWeight: 700,
            borderRadius: '14px'
          }}
        >
          {Math.abs(offsetX) >= 85 ? 'Solte para remover' : 'Arraste para remover'}
        </div>
      )}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          transform: `translateX(${offsetX}px)`,
          opacity,
          transition: dragging ? 'none' : 'transform 0.2s ease, opacity 0.2s ease',
          touchAction: 'pan-y',
          width: '100%',
          boxSizing: 'border-box'
        }}
      >
        {children}
      </div>
    </div>
  );
}

const maskCpfDisplay = (value) => {
  if (!value) return 'Não informado';
  const str = String(value);
  if (str.includes('***')) return str;
  const digits = str.replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  return str;
};

// Gera apenas dica mascarada (2 primeiros caracteres + asteriscos) — NUNCA salva a senha real!
const makePasswordHint = (pwd) => {
  const s = String(pwd || '');
  if (s.length < 2) return '';
  return `${s.slice(0, 2)}${'*'.repeat(Math.max(6, s.length - 2))}`;
};

// Gera identificador limpo (slug) para subdomínio e link exclusivo da loja/empresa
const slugifyStoreName = (raw) => {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
};

// Detecta loja/empresa automaticamente por subdomínio (ex: minhaloja.geste.app.br), caminho (/empresa/slug) ou query (?empresa=slug)
const extractTenantSlugFromLocation = () => {
  if (typeof window === 'undefined') return '';
  try {
    const host = (window.location.hostname || '').toLowerCase();
    if (host.endsWith('.geste.app.br')) {
      const sub = host.slice(0, -'.geste.app.br'.length);
      if (sub && !sub.includes('.') && !['www', 'painel', 'app', 'gestao', 'loja', 'admin'].includes(sub)) {
        sessionStorage.setItem('geste_locked_tenant', sub);
        return sub;
      }
    }
    const pathMatch = (window.location.pathname || '').match(/^\/(?:empresa|loja)\/([a-zA-Z0-9_-]+)/i);
    if (pathMatch && pathMatch[1]) {
      const found = pathMatch[1].toLowerCase();
      sessionStorage.setItem('geste_locked_tenant', found);
      return found;
    }
    const qs = new URLSearchParams(window.location.search);
    const qParam = (qs.get('empresa') || qs.get('loja') || qs.get('store') || '').trim().toLowerCase();
    if (qParam) {
      sessionStorage.setItem('geste_locked_tenant', qParam);
      return qParam;
    }
    return (sessionStorage.getItem('geste_locked_tenant') || '').trim().toLowerCase();
  } catch {
    return '';
  }
};

// Catálogo oficial dos 2 Planos de Assinatura Mensal GESTE (30 dias grátis no cadastro!)
const ALL_OPERATIONAL_TABS = ['produtos', 'estoque', 'movimentacoes', 'compras', 'servicos', 'relatorios', 'crm', 'pedidos', 'perfil', 'planos', 'sistema', 'hub'];

const GESTE_PLANS = [
  {
    id: 'basico',
    order: 1,
    name: 'GESTE Básico',
    tagline: 'Acesso completo à plataforma com limite de 30 pedidos/dia (sem apps)',
    audience: 'Lojas iniciando operação online e controle de estoque',
    monthlyPrice: 49,
    dailyOrdersLimit: 30,
    allowsApps: false,
    usersLimit: 'Até 20 usuários',
    includesPrev: null,
    allowedTabs: ALL_OPERATIONAL_TABS,
    features: [
      'Acesso liberado a Estoque, Produtos, Ficha Técnica, Compras, CRM e Relatórios',
      'Loja Online própria (nomedaloja.geste.app.br) + Checkout PIX e Cartão',
      'Ordens de Serviço (agendamentos online e presencial) + Conta Mercado Pago própria',
      'Limite de até 30 pedidos por dia na plataforma',
      'Até 20 usuários na equipe (RBAC) com proteção LGPD',
      'Sem aplicativos Android nativos (.APK) e sem notificações Push no celular',
    ],
  },
  {
    id: 'completo',
    order: 2,
    name: 'GESTE Completo',
    tagline: 'Tudo 100% ilimitado + Aplicativos Android Nativos + Push 24h',
    audience: 'Empresas em escala sem limites de pedidos e com apps próprios',
    badge: 'Tudo Ilimitado + Apps',
    monthlyPrice: 299,
    dailyOrdersLimit: null,
    allowsApps: true,
    usersLimit: 'Usuários ilimitados',
    includesPrev: 'GESTE Básico',
    allowedTabs: ALL_OPERATIONAL_TABS,
    features: [
      'Pedidos ILIMITADOS por dia na loja online e no painel',
      'Usuários ILIMITADOS na equipe',
      'EXCLUSIVO: Aplicativo Android nativo GESTE Gestão (.APK)',
      'EXCLUSIVO: Aplicativo Android nativo GESTE Loja (.APK)',
      'EXCLUSIVO: Notificações Push 24h no celular (vendas, produtos, cupons e ofertas)',
      'Backup prioritário em nuvem + Suporte VIP dedicado',
    ],
  },
];

const normalizePlanId = (rawId) => {
  const id = String(rawId || '').trim().toLowerCase();
  if (id === 'completo' || id === 'infinito') return 'completo';
  return 'basico';
};

const PLAN_COMPARISON_ROWS = [
  { label: 'Produtos, Ficha Técnica, Estoque Atual, Movimentações e Compras', basicVal: 'Incluso', fullVal: 'Incluso' },
  { label: 'CRM Kanban, Relatórios, Curva ABC, Excel/PDF e Despesas', basicVal: 'Incluso', fullVal: 'Incluso' },
  { label: 'Loja Online própria (nomedaloja.geste.app.br) + Conta Mercado Pago própria', basicVal: 'Incluso', fullVal: 'Incluso' },
  { label: 'Ordens de Serviço (Online Agendada + Presencial) e Chat interno', basicVal: 'Incluso', fullVal: 'Incluso' },
  { label: 'Cupons de Desconto, Ofertas Relâmpago, Avaliações e NF-e/DANFE', basicVal: 'Incluso', fullVal: 'Incluso' },
  { label: 'Limite de Pedidos por Dia na Plataforma', basicVal: 'Até 30 / dia', fullVal: 'Ilimitados' },
  { label: 'Usuários da Equipe (RBAC)', basicVal: 'Até 20', fullVal: 'Ilimitados' },
  { label: 'Aplicativos Android Nativos (GESTE Gestão + GESTE Loja)', basicVal: '—', fullVal: 'Incluso' },
  { label: 'Notificações Push 24h no celular + Suporte VIP', basicVal: '—', fullVal: 'Incluso' },
];

const TAB_MIN_PLAN = {};

const getStatusDetails = (qty) => { const quantity = Number(qty);
  if (quantity <= 5) return { text: 'Estoque Crítico', className: 'status-critical' };
  if (quantity <= 20) return { text: 'Estoque Baixo', className: 'status-low-stock' };
  return { text: 'Em Estoque', className: 'status-in-stock' };
};

function App() {
  // Auth & User State
  const [currentUser, setCurrentUser] = useState(() => JSON.parse(localStorage.getItem('controle_user')) || null);
  const [loginMode, setLoginMode] = useState('login'); // 'login' | 'register'
  const [loginData, setLoginData] = useState({ name: '', email: '', password: '', company: '', companyCnpj: '', companyEmail: '', role: 'Vendedor', phone: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [authFeedback, setAuthFeedback] = useState(null); // { type: 'success' | 'error', title: string, text: string }
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  // Verificação obrigatória por Código OTP de 6 dígitos ANTES de criar a conta
  const [adminOtpChallenge, setAdminOtpChallenge] = useState(null);
  const [adminOtpInput, setAdminOtpInput] = useState('');
  const [adminOtpCooldown, setAdminOtpCooldown] = useState(0);
  // Redefinição de senha em página própria e separada (/redefinir-senha)
  const [passwordResetChallenge, setPasswordResetChallenge] = useState(null); // { status: 'checking'|'ready'|'invalid'|'success', oobCode, email, errorMsg, successMsg }
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);

  useEffect(() => {
    if (adminOtpCooldown <= 0) return;
    const t = setInterval(() => setAdminOtpCooldown(c => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [adminOtpCooldown]);

  // Detecta link de redefinição de senha (/#/redefinir-senha?oobCode=... ou /?mode=resetPassword&oobCode=...) ou retorno (?resetDone=1)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parseResetParams = () => {
      const searchParams = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash || '';
      const hashQuery = rawHash.includes('?') ? rawHash.slice(rawHash.indexOf('?') + 1) : '';
      const hashParams = new URLSearchParams(hashQuery);
      const isResetRoute = rawHash.includes('redefinir-senha') || window.location.pathname.includes('redefinir-senha');
      const mode = hashParams.get('mode') || searchParams.get('mode') || (isResetRoute ? 'resetPassword' : '');
      const oobCode = hashParams.get('oobCode') || searchParams.get('oobCode') || '';
      const resetDone = hashParams.get('resetDone') || searchParams.get('resetDone') || '';
      const paramEmail = (hashParams.get('email') || searchParams.get('email') || '').trim().toLowerCase();

      if (mode === 'resetPassword' && oobCode) {
        setPasswordResetChallenge({ status: 'checking', oobCode, email: paramEmail, errorMsg: '', successMsg: '' });
        verifyPasswordResetCode(auth, oobCode)
          .then((verifiedEmail) => {
            const clean = (verifiedEmail || paramEmail || '').trim().toLowerCase();
            setPasswordResetChallenge({ status: 'ready', oobCode, email: clean, errorMsg: '', successMsg: '' });
            if (clean) setLoginData(prev => ({ ...prev, email: clean, password: '' }));
          })
          .catch(() => {
            setPasswordResetChallenge({
              status: 'invalid',
              oobCode: '',
              email: paramEmail,
              errorMsg: 'Este link de redefinição expirou ou já foi utilizado. Volte para a tela inicial e solicite um novo link.',
              successMsg: '',
            });
          });
      } else if (resetDone === '1') {
        setLoginMode('login');
        if (paramEmail) setLoginData(prev => ({ ...prev, email: paramEmail, password: '' }));
        setAuthFeedback({
          type: 'success',
          title: 'Senha alterada! Agora é só entrar',
          text: `Digite sua nova senha abaixo${paramEmail ? ` para ${paramEmail}` : ''} e toque em "Entrar no Sistema".`
        });
        try { window.history.replaceState({}, '', window.location.pathname); } catch {}
      }
    };

    parseResetParams();
    window.addEventListener('hashchange', parseResetParams);
    return () => window.removeEventListener('hashchange', parseResetParams);
  }, []);

  // Rola o formulário de login/cadastro para o topo sempre que aparecer aviso ou a tela do código de 6 dígitos
  useEffect(() => {
    if (authFeedback || adminOtpChallenge) {
      try {
        document.querySelector('.responsive-admin-login-form-container')?.scrollTo({ top: 0, behavior: 'smooth' });
        document.querySelector('.login-page-shell')?.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    }
  }, [authFeedback, adminOtpChallenge]);

  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [orders, setOrders] = useState([]);
  const [pageViews, setPageViews] = useState([]);
  const [activeTab, setActiveTab] = useState('estoque'); // 'estoque', 'movimentacoes', 'relatorios', 'compras'
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (isRunningInAndroidApp()) {
      document.documentElement.classList.add('is-android-app');
      document.body.classList.add('is-android-app');
    }
  }, []);

  const [planBillingView, setPlanBillingView] = useState('monthly');
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false);
  const [isPayingPlan, setIsPayingPlan] = useState(false);
  const [planPixPayment, setPlanPixPayment] = useState(null);
  const [planPaymentFeedback, setPlanPaymentFeedback] = useState(null);

  // Polling automático do PIX Mercado Pago para liberação instantânea de planos/upgrade no Gestão
  useEffect(() => {
    if (!planPixPayment || !planPixPayment.id || !currentUser) return;
    const intervalId = setInterval(async () => {
      try {
        const res = await fetch(`https://geste.app.br/mp-api/v1/payments/${planPixPayment.id}?paymentScope=platform_plan`, {
          headers: { 'X-Payment-Scope': 'platform_plan' }
        });
        const data = await res.json().catch(() => ({}));
        if (data.status === 'approved') {
          clearInterval(intervalId);
          const compId = (currentUser.companyCnpj || currentUser.cnpj || '').replace(/\D/g, '');
          const nowIso = new Date().toISOString();
          const targetPlanId = planPixPayment.targetPlan.id;
          if (compId) {
            await setDoc(doc(db, 'companies', compId), {
              plan: targetPlanId,
              planStatus: 'active',
              planBillingMode: planPixPayment.billingMode || 'monthly',
              planPaidAt: nowIso,
              planPaymentId: String(planPixPayment.id),
              planUpdatedAt: nowIso
            }, { merge: true });
          }
          const cleanEmail = (currentUser.email || '').trim().toLowerCase();
          if (cleanEmail) {
            await setDoc(doc(db, 'users', cleanEmail), { plan: targetPlanId, planStatus: 'active' }, { merge: true });
          }
          const nextUser = { ...currentUser, plan: targetPlanId, planStatus: 'active' };
          setCurrentUser(nextUser);
          try { localStorage.setItem('controle_user', JSON.stringify(nextUser)); } catch {}
          const unlockedName = planPixPayment.targetPlan.name;
          setPlanPixPayment(null);
          setActiveTab('planos');
          setPlanPaymentFeedback({
            type: 'success',
            text: `Pagamento PIX confirmado! O pacote ${unlockedName} foi ativado e todos os módulos já estão liberados.`
          });
        } else if (data.status === 'cancelled' || data.status === 'rejected') {
          clearInterval(intervalId);
          setPlanPixPayment(null);
          setPlanPaymentFeedback({
            type: 'error',
            text: 'Pagamento PIX cancelado ou expirado. Gere um novo QR Code quando desejar.'
          });
        }
      } catch (err) {
        console.warn('Polling PIX plano:', err);
      }
    }, 5000);
    return () => clearInterval(intervalId);
  }, [planPixPayment, currentUser?.email]);

  // Confirmação automática após retorno do pagamento do plano (?plan_return=1&order_nsu=...)
  useEffect(() => {
    if (!currentUser) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('plan_return') !== '1' && !params.get('transaction_nsu')) return;
    const orderNsu = params.get('order_nsu') || '';
    const savedRaw = localStorage.getItem('geste_pending_plan_upgrade');
    const saved = savedRaw ? JSON.parse(savedRaw) : null;
    const targetPlanId = params.get('target_plan') || saved?.targetPlanId || '';
    const targetBilling = params.get('billing') || saved?.billingMode || 'license';
    const checkOrderNsu = orderNsu || saved?.orderNsu || '';
    if (!checkOrderNsu || !targetPlanId) return;

    (async () => {
      try {
        const res = await fetch('https://geste.app.br/api/infinitepay/check-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNsu: checkOrderNsu,
            transactionNsu: params.get('transaction_nsu') || '',
            slug: params.get('slug') || saved?.slug || ''
          })
        });
        const data = await res.json().catch(() => ({}));
        if (data.paid || params.get('transaction_nsu')) {
          const compId = (currentUser.companyCnpj || currentUser.cnpj || saved?.companyCnpj || '').replace(/\D/g, '');
          const nowIso = new Date().toISOString();
          if (compId) {
            await setDoc(doc(db, 'companies', compId), {
              plan: targetPlanId,
              planStatus: 'active',
              planBillingMode: targetBilling,
              planPaidAt: nowIso,
              planOrderNsu: checkOrderNsu,
              planUpdatedAt: nowIso
            }, { merge: true });
          }
          const cleanEmail = (currentUser.email || '').trim().toLowerCase();
          if (cleanEmail) {
            await setDoc(doc(db, 'users', cleanEmail), { plan: targetPlanId, planStatus: 'active' }, { merge: true });
          }
          const nextUser = { ...currentUser, plan: targetPlanId, planStatus: 'active' };
          setCurrentUser(nextUser);
          try {
            localStorage.setItem('controle_user', JSON.stringify(nextUser));
            localStorage.removeItem('geste_pending_plan_upgrade');
            window.history.replaceState({}, document.title, window.location.pathname);
          } catch {}
          const unlockedPlan = GESTE_PLANS.find(p => p.id === targetPlanId);
          setActiveTab('planos');
          setPlanPaymentFeedback({
            type: 'success',
            text: `Pagamento confirmado! O pacote ${unlockedPlan?.name || targetPlanId} foi ativado e todos os módulos já estão liberados.`
          });
        }
      } catch (err) {
        console.warn('Erro ao verificar retorno do pagamento de plano:', err);
      }
    })();
  }, [currentUser?.email]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [sistemaSearch, setSistemaSearch] = useState('');
  const [sistemaFilter, setSistemaFilter] = useState('todos'); // 'todos' | 'clientes' | 'pedidos' | 'compras' | 'servicos'
  const [sistemaMonthFilter, setSistemaMonthFilter] = useState('ALL'); // 'ALL' | 'YYYY-MM'
  const [systemDetailsModal, setSystemDetailsModal] = useState(null);
  const [revealedPiiState, setRevealedPiiState] = useState({ uid: '', loading: false, data: null, error: '' });
  const [emailChangeModal, setEmailChangeModal] = useState(null); // { customer, newEmail, sendResetLink, loading, error, success }
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isChartModalOpen, setIsChartModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const EMPTY_PRODUCT_FORM = {
    name: '', sku: '', quantity: 0, location: '', price: 0, category: 'Peças de Bicicleta',
    batchCode: '', transferReason: '',
    allowDelivery: true, allowPickup: true,
    imageUrl: '', imageUrls: [], freeShipping: false, deliveryDays: 2,
    allowInstallments: false, maxInstallments: 1, hasInterest: false, interestRate: 0,
    description: '', specifications: [],
    includesService: false, serviceName: '', serviceDescription: '', serviceDuration: '',
    servicePrice: 0, servicePaymentOnSpot: false
  };
  const sanitizeSpecifications = (specs) =>
    (Array.isArray(specs) ? specs : [])
      .map(s => ({ label: String(s?.label || '').trim(), value: String(s?.value || '').trim() }))
      .filter(s => s.label && s.value);

  const [editItem, setEditItem] = useState(null);
  const [editFormData, setEditFormData] = useState(EMPTY_PRODUCT_FORM);
  const openEditProductModal = (item) => {
    setEditItem(item);
    setEditFormData({
      ...EMPTY_PRODUCT_FORM,
      name: item.name || '',
      sku: item.sku || '',
      quantity: item.quantity ?? 0,
      location: item.location || '',
      batchCode: item.batchCode || '',
      transferReason: '',
      allowDelivery: item.allowDelivery !== false,
      allowPickup: item.allowPickup !== false,
      price: item.price ?? 0,
      category: item.category || 'Peças de Bicicleta',
      imageUrl: item.imageUrl || '',
      imageUrls: item.imageUrls || [],
      freeShipping: !!item.freeShipping,
      deliveryDays: item.deliveryDays ?? 2,
      allowInstallments: !!item.allowInstallments,
      maxInstallments: item.maxInstallments || 1,
      hasInterest: !!item.hasInterest,
      interestRate: item.interestRate || 0,
      description: item.description || '',
      specifications: Array.isArray(item.specifications) ? item.specifications.map(s => ({ label: s.label || '', value: s.value || '' })) : [],
      includesService: false,
    });
    setIsEditModalOpen(true);
  };
  const [offerFormData, setOfferFormData] = useState({ itemId: '', offerPrice: 0, hours: 24 });
  const [coupons, setCoupons] = useState([]);
  const [isCouponModalOpen, setIsCouponModalOpen] = useState(false);
  const [newCoupon, setNewCoupon] = useState({ code: '', discount: 10, expireDate: '', minPurchaseValue: 0, usageLimit: '' });
  
  const [newItem, setNewItem] = useState(EMPTY_PRODUCT_FORM);
  const [skuGenOpen, setSkuGenOpen] = useState(false);
  const [skuGen, setSkuGen] = useState({ chars: 4, sep: '-', name: '', char1: '', char2: '', char3: '' });

  const generateSku = () => {
    let parts = [skuGen.name, skuGen.char1, skuGen.char2, skuGen.char3].filter(Boolean);
    parts = parts.map(p => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '').substring(0, skuGen.chars));
    setNewItem({...newItem, sku: parts.join(skuGen.sep)});
  };
  const [newOrder, setNewOrder] = useState({ supplier: '', cnpj: '', products: [], document: '', issueDate: '', totalValue: 0 });
  const [orderProduct, setOrderProduct] = useState({ sku: '', name: '', quantity: 1, price: 0, location: '' });
  const [showNotifications, setShowNotifications] = useState(false);
  const [adminNotifTab, setAdminNotifTab] = useState('todas'); // 'todas' | 'vendas' | 'mensagens' | 'estoque' | 'equipe'
  const [adminLiveMsgToast, setAdminLiveMsgToast] = useState(null); // { type: 'sale' | 'message', dealId, title, text }
  const [adminPushEnabled, setAdminPushEnabled] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.GesteAndroid?.isNotificationsEnabled) {
        return !!window.GesteAndroid.isNotificationsEnabled();
      }
      return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem('geste_admin_push') !== 'false';
    } catch { return false; }
  });
  const [dismissedAdminNotifIds, setDismissedAdminNotifIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('geste_dismissed_admin_notifs') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const dismissAdminNotif = (id) => {
    if (!id) return;
    setDismissedAdminNotifIds(prev => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id].slice(-300);
      try { localStorage.setItem('geste_dismissed_admin_notifs', JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const adminSessionStartRef = React.useRef(Date.now());
  const pushedAdminMsgRef = React.useRef(new Set());
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [movementFilter, setMovementFilter] = useState('ALL'); // ALL, ENTRADA, SAIDA
  
  // Profile Image State
  const [profileImage, setProfileImage] = useState(null);
  const fileInputRef = React.useRef(null);

  // CRM States
  const [deals, setDeals] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [isBirthdayMessageModalOpen, setIsBirthdayMessageModalOpen] = useState(false);
  const [birthdayMessageTemplate, setBirthdayMessageTemplate] = useState(`Parabéns, {nome}! 🎉

Hoje o dia é todo seu, e nós não poderíamos deixar de comemorar juntos! 🎂

Para deixar o seu aniversário ainda mais especial, preparamos um presente exclusivo para você. Use o cupom abaixo em sua próxima compra e garanta {desconto}% de desconto em todo o nosso site:

🎫 Cupom: *{cupom}*

Aproveite, pois ele é válido por tempo limitado!

Clique no link abaixo para escolher o seu presente:
🌐 https://geste.app.br/

Tenha um dia incrível e cheio de alegrias!`);
  const [birthdayDiscount, setBirthdayDiscount] = useState(25);
  
  const unreadClientMsgDeals = deals
    .filter(d => {
      if (!Array.isArray(d.messages) || d.messages.length === 0) return false;
      const lastNonSystem = [...d.messages].reverse().find(m => m.role !== 'system');
      return lastNonSystem?.role === 'client' && !d.chatViewedByAdmin;
    })
    .sort((a, b) => {
      const aLast = [...a.messages].reverse().find(m => m.role === 'client');
      const bLast = [...b.messages].reverse().find(m => m.role === 'client');
      return new Date(bLast?.date || b.date || 0).getTime() - new Date(aLast?.date || a.date || 0).getTime();
    });

  const clientChatDeals = deals
    .filter(d => Array.isArray(d.messages) && d.messages.some(m => m.role === 'client'))
    .sort((a, b) => {
      const aLast = [...a.messages].reverse().find(m => m.role !== 'system');
      const bLast = [...b.messages].reverse().find(m => m.role !== 'system');
      return new Date(bLast?.date || b.date || 0).getTime() - new Date(aLast?.date || a.date || 0).getTime();
    });

  const newOnlineSaleDeals = deals
    .filter(d => d.source === 'vitrine' && d.status !== 'Perdido' && !d.viewedByAdmin)
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  const recentOnlineSaleDeals = deals
    .filter(d => d.source === 'vitrine' && d.status !== 'Perdido')
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
    .slice(0, 30);

  const visibleOnlineSales = recentOnlineSaleDeals.filter(d => !dismissedAdminNotifIds.includes(`sale-${d.id}`));
  const visibleClientChats = clientChatDeals.filter((deal) => {
    const lastMsg = [...(deal.messages || [])].reverse().find(m => m.role !== 'system');
    return !dismissedAdminNotifIds.includes(`msg-${deal.id}-${lastMsg?.date || '0'}`);
  });

  const hasUnreadAdmin = unreadClientMsgDeals.length > 0 || newOnlineSaleDeals.length > 0;

  const [isDealModalOpen, setIsDealModalOpen] = useState(false);
  const [trackingModal, setTrackingModal] = useState(null);
  const [internalChat, setInternalChat] = useState(null);
  const [newDeal, setNewDeal] = useState({ client: '', phone: '', customerCpf: '', salesperson: currentUser?.name || '', title: '', value: 0, products: [] });
  const [dealProduct, setDealProduct] = useState({ sku: '', name: '', quantity: 1, price: 0 });
  const [crmTab, setCrmTab] = useState('dashboard');
  const [salesGoal, setSalesGoal] = useState(() => JSON.parse(localStorage.getItem('controle_goal')) || 30500);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  
  // Cart States
  const [cart, setCart] = useState(() => JSON.parse(localStorage.getItem('controle_cart')) || []);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [checkoutMethod, setCheckoutMethod] = useState('PIX');
  const [purchaseItem, setPurchaseItem] = useState(null);
  const [purchaseQuantity, setPurchaseQuantity] = useState(1);

  // Companies / Lojas States
  const [companies, setCompanies] = useState([]);
  const [teamUsers, setTeamUsers] = useState([]);
  const [newCompany, setNewCompany] = useState({ name: '', cnpj: '' });
  // Acesso total liberado para todos os membros autenticados da equipe (sem travas de cargo ou aprovação)
  const isAdmin = Boolean(currentUser);
  const isSubAdmin = Boolean(currentUser);
  const isManager = Boolean(currentUser);
  const pendingApprovals = [];

  // Subdomínio / Link Exclusivo Multi-Tenant da Empresa
  const [urlTenantSlug] = useState(() => extractTenantSlugFromLocation());
  const [storeSlugDraft, setStoreSlugDraft] = useState('');
  const [isSavingSlug, setIsSavingSlug] = useState(false);
  const [copiedLinkMsg, setCopiedLinkMsg] = useState('');

  // Configuração Multi-Tenant de Recebimento por Loja (Mercado Pago próprio da empresa)
  const [storePayPublicKey, setStorePayPublicKey] = useState('');
  const [storePayAccessToken, setStorePayAccessToken] = useState('');
  const [showStorePayToken, setShowStorePayToken] = useState(false);
  const [isSavingStorePay, setIsSavingStorePay] = useState(false);
  const [storePayFeedback, setStorePayFeedback] = useState(null);
  const [showMpGuide, setShowMpGuide] = useState(false);
  const [showSignupMpFields, setShowSignupMpFields] = useState(false);

  const resolvedCompanyFromUrl = (() => {
    if (!urlTenantSlug || !companies || companies.length === 0) return null;
    const cleanDigits = urlTenantSlug.replace(/\D/g, '');
    return companies.find(c =>
      (c.slug && c.slug.toLowerCase() === urlTenantSlug) ||
      slugifyStoreName(c.name) === urlTenantSlug ||
      (cleanDigits && (c.cnpj || '').replace(/\D/g, '') === cleanDigits) ||
      (c.id || '').toLowerCase() === urlTenantSlug
    ) || null;
  })();

  const tenantCompanyRecord = companies.find(c =>
    (c.cnpj || '').replace(/\D/g, '') === (currentUser?.companyCnpj || '').replace(/\D/g, '')
  ) || null;
  const effectiveCompanySlug = tenantCompanyRecord?.slug || slugifyStoreName(tenantCompanyRecord?.name || currentUser?.company || '') || (currentUser?.companyCnpj || '').replace(/\D/g, '');

  // Trava automaticamente o cadastro na empresa quando o vendedor abre o link exclusivo (?empresa=slug ou subdomínio)
  useEffect(() => {
    if (resolvedCompanyFromUrl) {
      setLoginData(prev => ({
        ...prev,
        companySelect: resolvedCompanyFromUrl.cnpj,
        companyCnpj: resolvedCompanyFromUrl.cnpj,
        company: resolvedCompanyFromUrl.name,
        companyEmail: resolvedCompanyFromUrl.email || prev.companyEmail || '',
        role: 'Vendedor',
      }));
    }
  }, [resolvedCompanyFromUrl?.cnpj]);

  useEffect(() => {
    if (effectiveCompanySlug && !storeSlugDraft) {
      setStoreSlugDraft(effectiveCompanySlug);
    }
  }, [effectiveCompanySlug]);

  useEffect(() => {
    if (tenantCompanyRecord?.mpPublicKey && !storePayPublicKey) {
      setStorePayPublicKey(tenantCompanyRecord.mpPublicKey);
    }
  }, [tenantCompanyRecord?.mpPublicKey]);

  const handleSaveStorePaymentConfig = async (e) => {
    e.preventDefault();
    if (!isAdmin || !currentUser?.companyCnpj) return;
    const pk = storePayPublicKey.trim();
    const token = storePayAccessToken.trim();
    if (!pk || !token) {
      setStorePayFeedback({
        type: 'error',
        text: 'Preencha tanto a Public Key quanto o Access Token da sua conta Mercado Pago.'
      });
      return;
    }
    setIsSavingStorePay(true);
    setStorePayFeedback(null);
    try {
      const fbUser = auth.currentUser;
      if (!fbUser) {
        throw new Error('Sessão expirada. Saia e entre novamente no GESTE Gestão.');
      }
      const idToken = await fbUser.getIdToken(true);
      const resp = await fetch('https://geste.app.br/api/admin/save-store-payment-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          companyCnpj: currentUser.companyCnpj,
          mpPublicKey: pk,
          mpAccessToken: token
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        setStorePayFeedback({
          type: 'error',
          text: data.error || 'Não foi possível validar as credenciais no Mercado Pago.'
        });
        return;
      }
      setStorePayAccessToken('');
      setShowStorePayToken(false);
      setStorePayFeedback({
        type: 'success',
        text: `Conta conectada com sucesso (${data.mpAccountHolder})! Todas as vendas da sua loja via PIX e Cartão agora caem direto nesta conta.`
      });
    } catch (err) {
      console.error('Erro ao salvar conta Mercado Pago da loja:', err);
      setStorePayFeedback({
        type: 'error',
        text: err?.message || 'Erro de conexão ao salvar as credenciais da loja.'
      });
    } finally {
      setIsSavingStorePay(false);
    }
  };

  const handleRemoveStorePaymentConfig = async () => {
    if (!isAdmin || !currentUser?.companyCnpj) return;
    if (!window.confirm('Deseja desconectar a conta própria do Mercado Pago desta loja? Enquanto desconectada, a loja voltará a usar a conta padrão da plataforma.')) {
      return;
    }
    setIsSavingStorePay(true);
    setStorePayFeedback(null);
    try {
      const fbUser = auth.currentUser;
      if (!fbUser) {
        throw new Error('Sessão expirada. Saia e entre novamente no GESTE Gestão.');
      }
      const idToken = await fbUser.getIdToken(true);
      const resp = await fetch('https://geste.app.br/api/admin/remove-store-payment-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ companyCnpj: currentUser.companyCnpj })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        setStorePayFeedback({
          type: 'error',
          text: data.error || 'Não foi possível desconectar a conta agora.'
        });
        return;
      }
      setStorePayPublicKey('');
      setStorePayAccessToken('');
      setStorePayFeedback({
        type: 'success',
        text: 'Conta própria desconectada com segurança.'
      });
    } catch (err) {
      console.error('Erro ao remover conta Mercado Pago da loja:', err);
      setStorePayFeedback({
        type: 'error',
        text: err?.message || 'Erro de conexão ao desconectar a conta.'
      });
    } finally {
      setIsSavingStorePay(false);
    }
  };

  const handleSaveCompanySlug = async (e) => {
    e.preventDefault();
    if (!isAdmin || !currentUser?.companyCnpj) return;
    const cleanSlug = slugifyStoreName(storeSlugDraft);
    if (!cleanSlug || cleanSlug.length < 3) {
      alert('Escolha um endereço com pelo menos 3 letras ou números (ex: minhaloja).');
      return;
    }
    const myDigits = currentUser.companyCnpj.replace(/\D/g, '');
    const conflict = companies.find(c =>
      (c.cnpj || '').replace(/\D/g, '') !== myDigits &&
      ((c.slug || '').toLowerCase() === cleanSlug || slugifyStoreName(c.name) === cleanSlug)
    );
    if (conflict) {
      alert(`O endereço "${cleanSlug}" já está sendo usado por outra loja. Escolha outro nome.`);
      return;
    }
    setIsSavingSlug(true);
    try {
      await setDoc(doc(db, 'companies', myDigits), {
        slug: cleanSlug,
        slugUpdatedAt: new Date().toISOString(),
      }, { merge: true });
      setStoreSlugDraft(cleanSlug);
      setCopiedLinkMsg('Endereço exclusivo salvo com sucesso!');
      setTimeout(() => setCopiedLinkMsg(''), 3500);
    } catch (err) {
      console.error(err);
      alert('Não foi possível salvar o endereço agora.');
    } finally {
      setIsSavingSlug(false);
    }
  };

  const handleCopyExclusiveLink = (url, label) => {
    try {
      navigator.clipboard?.writeText(url);
      setCopiedLinkMsg(`${label} copiado!`);
      setTimeout(() => setCopiedLinkMsg(''), 3000);
    } catch {
      prompt(`Copie o ${label}:`, url);
    }
  };
  
  // Expenses State
  const [expenses, setExpenses] = useState([]);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [newExpense, setNewExpense] = useState({ description: '', amount: '', dueDate: '', status: 'Pendente' });

  // Ordens de Serviço (Online Agendadas + Presenciais)
  const DEFAULT_SERVICE_SLOTS = ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'];
  const EMPTY_SERVICE_ORDER = {
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    customerPassword: '',
    customerCpf: '',
    customerAddress: '',
    unitName: '',
    selectedProductId: '',
    productName: '',
    serviceName: '',
    serviceDetails: '',
    serviceReport: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    scheduledTime: '09:00',
    totalValue: '',
    paymentMethod: 'Pagamento na Hora',
    paymentStatus: 'A Receber na Hora',
    status: 'Agendada',
    technician: '',
    deductStock: false,
  };
  const [serviceOrders, setServiceOrders] = useState([]);
  const [serviceOrderSearch, setServiceOrderSearch] = useState('');
  const [serviceOrderStatusFilter, setServiceOrderStatusFilter] = useState('TODAS');
  const [serviceOrderOriginFilter, setServiceOrderOriginFilter] = useState('TODAS');
  const [serviceOrderMonthFilter, setServiceOrderMonthFilter] = useState('TODOS');
  const [serviceOrderDateStart, setServiceOrderDateStart] = useState('');
  const [serviceOrderDateEnd, setServiceOrderDateEnd] = useState('');
  const [isNewServiceOrderModalOpen, setIsNewServiceOrderModalOpen] = useState(false);
  const [isSavingServiceOrder, setIsSavingServiceOrder] = useState(false);
  const [newServiceOrder, setNewServiceOrder] = useState(EMPTY_SERVICE_ORDER);
  const [showServiceSettingsPanel, setShowServiceSettingsPanel] = useState(false);
  const [newUnitDraft, setNewUnitDraft] = useState({ name: '', address: '' });
  const [newServiceTypeDraft, setNewServiceTypeDraft] = useState({ name: '', price: '', duration: '' });
  const [newTimeSlotDraft, setNewTimeSlotDraft] = useState('');
  const [isSavingServiceSettings, setIsSavingServiceSettings] = useState(false);
  const [serviceReportModal, setServiceReportModal] = useState(null); // { os, reportText, saving }

  // Central de Suporte, Cancelamentos e Monitor de Falhas
  const [supportTickets, setSupportTickets] = useState([]);
  const [systemIncidents, setSystemIncidents] = useState([]);
  const [supportSubTab, setSupportSubTab] = useState('chamados'); // 'chamados' | 'falhas'
  const [supportFilterStatus, setSupportFilterStatus] = useState('TODOS');
  const [incidentFilterStatus, setIncidentFilterStatus] = useState('TODOS');
  const [ticketAdminReplyDrafts, setTicketAdminReplyDrafts] = useState({});
  const [isSendingTicketReply, setIsSendingTicketReply] = useState('');
  const [isCancellingDealId, setIsCancellingDealId] = useState('');
  const [incidentNoteDrafts, setIncidentNoteDrafts] = useState({});
  const [showNewIncidentForm, setShowNewIncidentForm] = useState(false);
  const [newIncidentDraft, setNewIncidentDraft] = useState({ module: 'Sistema', severity: 'Média', title: '', details: '' });
  const [emailHealthStatus, setEmailHealthStatus] = useState({ loaded: false, configured: false, provider: '', from: '' });
  const [productQuestions, setProductQuestions] = useState([]);
  const [questionAnswerDrafts, setQuestionAnswerDrafts] = useState({});
  const [isAnsweringQuestion, setIsAnsweringQuestion] = useState('');
  const [damageModal, setDamageModal] = useState(null); // { itemId, quantity, defectType, disposition, note, saving }
  const [cancelReviewModal, setCancelReviewModal] = useState(null); // { dealId, ticket, responseText, doMpRefund, confirmWord, submitting }
  const [pickupInstructionsDraft, setPickupInstructionsDraft] = useState('');
  const [storeSupportEmailDraft, setStoreSupportEmailDraft] = useState('');
  const [shippingCfgDraft, setShippingCfgDraft] = useState(null); // { storeZip, shippingBaseFee, shippingPricePerKm, shippingMaxKm, freeShippingAbove }
  const [isSavingStorePrefs, setIsSavingStorePrefs] = useState(false);

  const [devServices, setDevServices] = useState([]);
  const [isDevManagerOpen, setIsDevManagerOpen] = useState(false);
  const [isDevModalOpen, setIsDevModalOpen] = useState(false);
  const [newDevService, setNewDevService] = useState({ title: '', value: '', dueDate: '', status: 'Pendente' });

  // Google Sheets Archive State
  const [sheetsData, setSheetsData] = useState({});
  const [sheetsLoading, setSheetsLoading] = useState(false);
  const [sheetsLoaded, setSheetsLoaded] = useState(false);
  const [sheetsActiveTab, setSheetsActiveTab] = useState('Vendas Arquivadas');

    // Consulta status do motor de e-mail anti-spam (Resend) ao abrir Suporte e Falhas
    React.useEffect(() => {
      if (activeTab === 'suporte' && !emailHealthStatus.loaded) {
        fetch('https://geste.app.br/api/email/status')
          .then(r => r.json())
          .then(d => setEmailHealthStatus({ loaded: true, configured: !!d?.configured, provider: d?.provider || '', from: d?.from || '' }))
          .catch(() => setEmailHealthStatus({ loaded: true, configured: false, provider: 'Indisponível', from: '' }));
      }
    }, [activeTab, emailHealthStatus.loaded]);

    // Envio de e-mail transacional anti-spam (prioriza Resend autenticado no servidor, fallback EmailJS)
    const sendAdminEmailPreferServer = async ({ to, subject, html, replyTo, fromName }) => {
      const cleanTo = String(to || '').trim().toLowerCase();
      if (!cleanTo) return false;
      try {
        const resp = await fetch('https://geste.app.br/api/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: cleanTo,
            subject,
            html,
            replyTo: replyTo || currentUser?.email || undefined,
            fromName: fromName || currentUser?.company || 'GESTE Gestão',
            companyCnpj: currentUser?.companyCnpj || '',
          }),
        });
        const json = await resp.json().catch(() => ({}));
        if (resp.ok && json?.ok) return true;
      } catch (err) {
        console.warn('Fallback EmailJS no painel:', err?.message || err);
      }
      await emailjs.send(
        'service_n2k30o9',
        'template_tht2nks',
        { to_email: cleanTo, subject, html_message: html },
        { publicKey: 'mNLHg4WMPI_KmzA8c' }
      );
      return true;
    };

    const handleReplySupportTicket = async (ticket) => {
      const replyText = (ticketAdminReplyDrafts[ticket.id] || '').trim();
      if (!replyText) return;
      setIsSendingTicketReply(ticket.id);
      try {
        const nowIso = new Date().toISOString();
        const prevReplies = Array.isArray(ticket.replies) ? ticket.replies : [];
        const nextStatus = ticket.status === 'Aberto' ? 'Em Análise' : ticket.status;
        await updateDoc(doc(db, 'support_tickets', ticket.id), {
          replies: [
            ...prevReplies,
            {
              sender: 'loja',
              authorName: currentUser?.name || currentUser?.company || 'Equipe da Loja',
              message: replyText,
              createdAt: nowIso,
            },
          ],
          status: nextStatus,
          updatedAt: nowIso,
        });
        setTicketAdminReplyDrafts(prev => ({ ...prev, [ticket.id]: '' }));

        // Envia resposta limpa para o e-mail do cliente
        if (ticket.customerEmail) {
          const storeName = currentUser?.company || ticket.companyName || 'Loja';
          const escapedReply = replyText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>');
          const replyHtml = `
            <div style="font-family: Arial, Helvetica, sans-serif; color: #1f2937; max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
              <div style="background: #f97316; padding: 18px 24px; color: #ffffff;">
                <strong style="font-size: 18px;">${storeName}</strong>
                <div style="font-size: 13px; opacity: 0.95; margin-top: 2px;">Resposta ao seu chamado ${ticket.protocol || ''}</div>
              </div>
              <div style="padding: 22px 24px; font-size: 14px; line-height: 1.6;">
                <p style="margin: 0 0 12px;">Olá, <strong>${ticket.customerName || 'Cliente'}</strong>.</p>
                <p style="margin: 0 0 12px;">A equipe da <strong>${storeName}</strong> respondeu ao seu atendimento:</p>
                <div style="background: #f8fafc; border-left: 3px solid #f97316; padding: 12px 14px; border-radius: 4px; margin-bottom: 16px;">
                  ${escapedReply}
                </div>
                <p style="margin: 0; font-size: 13px; color: #64748b;">Você pode acompanhar todo o histórico em <strong>Suporte → Meus Chamados</strong> na loja ou responder a este e-mail.</p>
              </div>
            </div>
          `;
          await sendAdminEmailPreferServer({
            to: ticket.customerEmail,
            subject: `Resposta ao chamado ${ticket.protocol || ''} — ${storeName}`,
            html: replyHtml,
            replyTo: currentUser?.email || undefined,
            fromName: storeName,
          }).catch(() => {});
        }
      } catch (err) {
        console.error('Erro ao responder chamado:', err);
        alert('Erro ao enviar resposta: ' + (err?.message || 'tente novamente.'));
      }
      setIsSendingTicketReply('');
    };

    const handleUpdateSupportTicketStatus = async (ticket, nextStatus) => {
      try {
        const nowIso = new Date().toISOString();
        await updateDoc(doc(db, 'support_tickets', ticket.id), {
          status: nextStatus,
          ...(nextStatus === 'Resolvido' ? { resolvedAt: nowIso, resolvedBy: currentUser?.email || '' } : {}),
          updatedAt: nowIso,
        });
      } catch (err) {
        alert('Erro ao atualizar status do chamado: ' + (err?.message || 'tente novamente.'));
      }
    };

    // Abre o modal de revisão manual e segura de cancelamento (SEM estorno automático acidental!)
    const handleApproveOrderCancellation = (dealId, ticket = null) => {
      if (!dealId) return;
      setCancelReviewModal({
        dealId,
        ticket: ticket || null,
        responseText: '',
        doMpRefund: false,
        confirmWord: '',
        submitting: false,
      });
    };

    const handleSubmitCancelDecision = async (decision) => {
      if (!cancelReviewModal?.dealId) return;
      const respText = (cancelReviewModal.responseText || '').trim();
      if (!respText) {
        alert('Escreva uma resposta/parecer para o cliente (vai para o Chat do Pedido e para o e-mail) antes de concluir.');
        return;
      }
      if (decision === 'approve' && cancelReviewModal.doMpRefund) {
        if (String(cancelReviewModal.confirmWord || '').trim().toUpperCase() !== 'ESTORNAR') {
          alert('Para acionar o estorno online no Mercado Pago, digite a palavra ESTORNAR no campo de confirmação.');
          return;
        }
      }
      setCancelReviewModal(prev => prev ? ({ ...prev, submitting: true }) : null);
      setIsCancellingDealId(cancelReviewModal.dealId);
      try {
        const fbUser = auth.currentUser;
        if (!fbUser) throw new Error('Sessão expirada. Entre novamente no GESTE Gestão.');
        const idToken = await fbUser.getIdToken();

        if (decision === 'reject') {
          const resp = await fetch('https://geste.app.br/api/admin/reject-cancel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
            body: JSON.stringify({
              dealId: cancelReviewModal.dealId,
              companyCnpj: currentUser?.companyCnpj || '',
              ticketId: cancelReviewModal.ticket?.id || '',
              responseMessage: respText,
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data?.ok) throw new Error(data?.error || 'Não foi possível registrar a recusa.');
          alert(`Solicitação recusada. O pedido continua ativo e sua resposta foi enviada no Chat do Pedido e por e-mail.`);
          setCancelReviewModal(null);
        } else {
          const resp = await fetch('https://geste.app.br/api/admin/cancel-deal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
            body: JSON.stringify({
              dealId: cancelReviewModal.dealId,
              companyCnpj: currentUser?.companyCnpj || '',
              reason: cancelReviewModal.ticket?.message || respText,
              approvalResponse: respText,
              ticketId: cancelReviewModal.ticket?.id || '',
              refundMercadoPago: Boolean(cancelReviewModal.doMpRefund),
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data?.ok) {
            throw new Error(data?.error || 'Não foi possível concluir o cancelamento.');
          }
          alert(
            `Cancelamento aprovado para o Pedido #${String(cancelReviewModal.dealId).slice(-6)}!\n\n` +
            `• Estoque devolvido: ${data.restoredItemsCount || 0} unidade(s)\n` +
            `• Status do reembolso: ${data.refundMessage || 'A combinar / manual'}\n` +
            `• Sua resposta foi registrada no Chat do Pedido e enviada ao cliente.`
          );
          setCancelReviewModal(null);
        }
      } catch (err) {
        console.error('Erro na decisão de cancelamento:', err);
        alert('Erro: ' + (err?.message || 'tente novamente.'));
        setCancelReviewModal(prev => prev ? ({ ...prev, submitting: false }) : null);
      }
      setIsCancellingDealId('');
    };

    const handleUpdateIncidentStatus = async (incident, nextStatus) => {
      try {
        const nowIso = new Date().toISOString();
        const note = incidentNoteDrafts[incident.id] !== undefined ? incidentNoteDrafts[incident.id] : (incident.resolutionNote || '');
        await updateDoc(doc(db, 'system_incidents', incident.id), {
          status: nextStatus,
          resolutionNote: note,
          ...(nextStatus === 'Resolvido' ? { resolvedAt: nowIso, resolvedBy: currentUser?.name || currentUser?.email || '' } : {}),
          updatedAt: nowIso,
        });
      } catch (err) {
        alert('Erro ao atualizar falha: ' + (err?.message || 'tente novamente.'));
      }
    };

    const handleCreateManualIncident = async (e) => {
      e.preventDefault();
      if (!newIncidentDraft.title.trim()) return;
      try {
        const nowIso = new Date().toISOString();
        await addDoc(collection(db, 'system_incidents'), {
          companyCnpj: currentUser?.companyCnpj || '',
          module: newIncidentDraft.module || 'Sistema',
          severity: newIncidentDraft.severity || 'Média',
          title: newIncidentDraft.title.trim(),
          details: newIncidentDraft.details.trim(),
          source: 'manual-equipe',
          status: 'Novo',
          resolutionNote: '',
          createdBy: currentUser?.name || currentUser?.email || '',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        setNewIncidentDraft({ module: 'Sistema', severity: 'Média', title: '', details: '' });
        setShowNewIncidentForm(false);
      } catch (err) {
        alert('Erro ao registrar ocorrência: ' + (err?.message || 'tente novamente.'));
      }
    };

    const handleAnswerProductQuestion = async (qItem) => {
      const answerText = (questionAnswerDrafts[qItem.id] || '').trim();
      if (!answerText) return;
      setIsAnsweringQuestion(qItem.id);
      try {
        const nowIso = new Date().toISOString();
        await updateDoc(doc(db, 'product_questions', qItem.id), {
          answer: answerText,
          answeredBy: currentUser?.name || currentUser?.company || 'Equipe da Loja',
          answeredAt: nowIso,
          status: 'Respondida',
        });
        setQuestionAnswerDrafts(prev => ({ ...prev, [qItem.id]: '' }));
      } catch (err) {
        alert('Erro ao responder pergunta: ' + (err?.message || 'tente novamente.'));
      }
      setIsAnsweringQuestion('');
    };

    const handleSubmitDamageReport = async (e) => {
      e.preventDefault();
      if (!damageModal?.itemId) return;
      const targetItem = items.find(i => i.id === damageModal.itemId);
      if (!targetItem) return;
      const qty = Math.max(1, Number(damageModal.quantity || 1));
      if (qty > Number(targetItem.quantity || 0)) {
        alert(`A quantidade avariada (${qty}) não pode ser maior que o estoque vendável atual (${targetItem.quantity}).`);
        return;
      }
      setDamageModal(prev => ({ ...prev, saving: true }));
      try {
        const nowIso = new Date().toISOString();
        const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';
        const nextGoodQty = Math.max(0, Number(targetItem.quantity || 0) - qty);
        const keepInQuarantine = damageModal.disposition !== 'Descarte Definitivo';
        const nextDamagedQty = Number(targetItem.damagedQty || 0) + (keepInQuarantine ? qty : 0);
        const lossValue = qty * Number(targetItem.price || 0);

        await setDoc(doc(db, 'items', targetItem.id), {
          ...targetItem,
          quantity: nextGoodQty,
          damagedQty: nextDamagedQty,
          lastMovementDate: nowIso,
        });

        const reasonStr = `Avaria/Defeito: ${damageModal.defectType} · Destino: ${damageModal.disposition}${damageModal.note?.trim() ? ` · Obs.: ${damageModal.note.trim()}` : ''}`;
        await setDoc(doc(db, 'movements', `AV-${Date.now()}`), {
          id: `AV-${Date.now()}`,
          itemId: targetItem.id,
          itemName: targetItem.name,
          sku: targetItem.sku,
          type: 'PERDA',
          quantity: qty,
          lossValue,
          defectType: damageModal.defectType,
          disposition: damageModal.disposition,
          reason: reasonStr,
          user: currentUser?.name || currentUser?.email || 'Equipe',
          companyCnpj: activeCnpj,
          date: nowIso,
        });

        setDamageModal(null);
        alert(
          `Avaria registrada com sucesso!\n\n` +
          `• Deduzido do estoque vendável: ${qty} un. (agora ${nextGoodQty} un. boas)\n` +
          `• Prejuízo contabilizado em Relatórios → Perdas: R$ ${lossValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n` +
          `• O Giro de Vendas NÃO foi distorcido.`
        );
      } catch (err) {
        console.error('Erro ao registrar avaria:', err);
        alert('Erro ao registrar avaria: ' + (err?.message || 'tente novamente.'));
        setDamageModal(prev => prev ? ({ ...prev, saving: false }) : null);
      }
    };

    const handleSaveStorePrefs = async (partialUpdates) => {
      const targetDocId = activeCompanyRecord?.id || (currentUser?.companyCnpj || currentUser?.cnpj || '').replace(/\D/g, '');
      if (!targetDocId) return;
      setIsSavingStorePrefs(true);
      try {
        await setDoc(doc(db, 'companies', targetDocId), {
          ...partialUpdates,
          updatedAt: new Date().toISOString(),
        }, { merge: true });
      } catch (err) {
        alert('Erro ao salvar configurações da loja: ' + (err?.message || 'tente novamente.'));
      }
      setIsSavingStorePrefs(false);
    };

    const handleStoreLogoFileChange = (file) => {
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) {
        alert('A imagem da logo deve ter no máximo 3MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = async () => {
          const maxDim = 260;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/png', 0.9);
          await handleSaveStorePrefs({ logoUrl: dataUrl });
          alert('Logo da loja atualizada! Ela já aparecerá na sua loja online.');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    };

    // Auto-load sheets when Sistema tab is opened
    React.useEffect(() => {
      if (activeTab === 'sistema' && !sheetsLoaded && !sheetsLoading) {
        handleLoadSheets();
      }
    }, [activeTab]);

  const handleLoadSheets = async () => {
    setSheetsLoading(true);
    try {
      const data = await fetchAllSheets();
      setSheetsData(data);
      setSheetsLoaded(true);
    } catch(err) {
      console.error('Erro ao carregar planilha:', err);
    } finally {
      setSheetsLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser || !currentUser.companyCnpj) {
      const unsubComp = onSnapshot(collection(db, 'companies'), (snap) => {
        setCompanies(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      });
      return () => { unsubComp(); };
    }

    const activeCnpj = currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00';
    const teamQ = query(collection(db, 'users'), where('companyCnpj', '==', activeCnpj));
    const unsubTeam = onSnapshot(teamQ, (snap) => {
      setTeamUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const itemsQ = query(collection(db, 'items'), where('companyCnpj', '==', activeCnpj));
    const unsubItems = onSnapshot(itemsQ, async (snap) => {
      const allItems = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      // Auto-expire offers: if offerEndsAt has passed, restore original price
      for (const item of allItems) {
        if (item.isOffer && item.offerEndsAt && new Date(item.offerEndsAt).getTime() < Date.now()) {
          try {
            await setDoc(doc(db, 'items', item.id), {
              ...item,
              price: item.originalPrice || item.price,
              isOffer: false,
              offerEndsAt: null
            });
            item.price = item.originalPrice || item.price;
            item.isOffer = false;
            item.offerEndsAt = null;
          } catch (e) { console.error('Erro ao expirar oferta:', e); }
        }
      }
      setItems(allItems);
    });

    const dealsQ = query(collection(db, 'deals'), where('companyCnpj', '==', activeCnpj));
    const unsubDeals = onSnapshot(dealsQ, (snap) => {
      setDeals(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const movQ = query(collection(db, 'movements'), where('companyCnpj', '==', activeCnpj));
    const unsubMov = onSnapshot(movQ, (snap) => {
      const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      list.sort((a, b) => new Date(b.date) - new Date(a.date));
      setMovements(list);
    });

    const expensesQ = query(collection(db, 'expenses'), where('companyCnpj', '==', activeCnpj));
    const unsubExpenses = onSnapshot(expensesQ, (snap) => {
      setExpenses(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const unsubDev = onSnapshot(query(collection(db, 'devServices'), where('companyCnpj', '==', activeCnpj)), (snap) => {
      setDevServices(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const unsubServiceOrders = onSnapshot(
      query(collection(db, 'service_orders'), where('companyCnpj', '==', activeCnpj)),
      (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        setServiceOrders(list);
      },
      (err) => console.warn('Aviso ao ler service_orders:', err?.code || err)
    );

    const unsubSupportTickets = onSnapshot(
      query(collection(db, 'support_tickets'), where('companyCnpj', '==', activeCnpj)),
      (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
        setSupportTickets(list);
      },
      (err) => console.warn('Aviso ao ler support_tickets:', err?.code || err)
    );

    const unsubSystemIncidents = onSnapshot(
      query(collection(db, 'system_incidents'), where('companyCnpj', '==', activeCnpj)),
      (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        setSystemIncidents(list);
      },
      (err) => console.warn('Aviso ao ler system_incidents:', err?.code || err)
    );

    const unsubProductQuestions = onSnapshot(
      query(collection(db, 'product_questions'), where('companyCnpj', '==', activeCnpj)),
      (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        setProductQuestions(list);
      },
      (err) => console.warn('Aviso ao ler product_questions:', err?.code || err)
    );

    const ordersQ = query(collection(db, 'orders'), where('companyCnpj', '==', activeCnpj));
    const unsubOrders = onSnapshot(ordersQ, (snap) => {
      setOrders(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const pageViewsQ = query(collection(db, 'pageViews'), where('companyCnpj', '==', activeCnpj));
    const unsubPageViews = onSnapshot(pageViewsQ, (snap) => {
      setPageViews(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const unsubComp = onSnapshot(collection(db, 'companies'), (snap) => {
      setCompanies(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const unsubCoupons = onSnapshot(query(collection(db, 'coupons'), where('companyCnpj', '==', activeCnpj)), (snap) => {
      setCoupons(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Combina clientes da coleção principal (filtrado por CNPJ) + subcoleção multi-tenant lojas/{cnpj}/clientes
    let customersPrimary = [];
    let customersTenant = [];
    const mergeCustomers = () => {
      const byKey = new Map();
      [...customersTenant, ...customersPrimary].forEach((c) => {
        const key = c.uid || (c.email ? c.email.toLowerCase() : '') || c.id;
        const prev = byKey.get(key) || {};
        byKey.set(key, { ...prev, ...c, id: c.uid || c.id || prev.id });
      });
      setCustomers(Array.from(byKey.values()));
    };

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), where('cnpj', '==', activeCnpj)),
      (snap) => {
        customersPrimary = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        mergeCustomers();
      },
      (err) => console.warn('Aviso ao ler customers:', err?.code || err)
    );

    const companyDigits = String(activeCnpj || '').replace(/\D/g, '');
    const unsubLojaClientes = companyDigits
      ? onSnapshot(
          collection(db, 'lojas', companyDigits, 'clientes'),
          (snap) => {
            customersTenant = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            mergeCustomers();
          },
          (err) => console.warn('Aviso ao ler lojas/{cnpj}/clientes:', err?.code || err)
        )
      : () => {};

    return () => { 
      unsubTeam();
      unsubItems(); 
      unsubDeals(); 
      unsubMov(); 
      unsubComp(); 
      unsubCoupons();
      unsubCustomers();
      unsubLojaClientes();
      unsubExpenses();
      unsubDev();
      unsubServiceOrders();
      unsubSupportTickets();
      unsubSystemIncidents();
      unsubProductQuestions();
      unsubOrders();
      unsubPageViews();
    };
  }, [currentUser]);

  // Revelação sob demanda (auditada) de dados sensíveis do cofre em camadas (AES-256 + HKDF)
  const handleRevealCustomerPii = async (targetUid) => {
    if (!isManager || !targetUid) return;
    setRevealedPiiState({ uid: targetUid, loading: true, data: null, error: '' });
    try {
      const fbUser = auth.currentUser;
      if (!fbUser) throw new Error('Sessão expirada. Entre novamente no GESTE Gestão.');
      const idToken = await fbUser.getIdToken(true);
      const res = await fetch('https://geste.app.br/api/admin/reveal-customer-pii', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ customerUid: targetUid })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setRevealedPiiState({ uid: targetUid, loading: false, data: null, error: json.error || 'Não foi possível revelar os dados do cofre.' });
        return;
      }
      setRevealedPiiState({ uid: targetUid, loading: false, data: json.data || {}, error: '' });
    } catch (err) {
      setRevealedPiiState({ uid: targetUid, loading: false, data: null, error: err?.message || 'Erro de conexão ao consultar cofre.' });
    }
  };

  // Troca segura de e-mail do cliente — EXCLUSIVA para Administrador autenticado
  const handleAdminChangeCustomerEmail = async (e) => {
    e.preventDefault();
    if (!isAdmin || !emailChangeModal?.customer) return;
    const target = emailChangeModal.customer;
    const cleanNew = (emailChangeModal.newEmail || '').trim().toLowerCase();
    const cleanOld = (target.email || '').trim().toLowerCase();

    if (!cleanNew || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanNew)) {
      setEmailChangeModal(prev => ({ ...prev, error: 'Digite um endereço de e-mail válido.' }));
      return;
    }
    if (cleanNew === cleanOld) {
      setEmailChangeModal(prev => ({ ...prev, error: 'O novo e-mail precisa ser diferente do atual.' }));
      return;
    }

    setEmailChangeModal(prev => ({ ...prev, loading: true, error: '', success: '' }));
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      let serverDone = false;
      let serverMsg = '';

      try {
        const res = await fetch('https://geste.app.br/api/admin/update-customer-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            customerUid: target.uid || target.id || '',
            oldEmail: cleanOld,
            newEmail: cleanNew,
            companyCnpj: currentUser?.companyCnpj || '',
            sendResetLink: !!emailChangeModal.sendResetLink,
          }),
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          serverDone = true;
          if (emailChangeModal.sendResetLink && data.resetUrl) {
            try {
              await sendBrandedPasswordResetEmail(cleanNew, data.resetUrl, 'GESTE Loja');
              serverMsg = `E-mail atualizado com sucesso para ${cleanNew} (login + cadastro) e link personalizado de nova senha enviado!`;
            } catch {
              serverMsg = `E-mail atualizado com sucesso para ${cleanNew}! Peça ao cliente para usar "Esqueci minha senha" na loja.`;
            }
          } else {
            serverMsg = `E-mail atualizado com sucesso para ${cleanNew} no login e no cadastro da loja!`;
          }
        } else if (!data?.fallback) {
          setEmailChangeModal(prev => ({ ...prev, loading: false, error: data?.error || 'Não foi possível alterar o e-mail.' }));
          return;
        }
      } catch (apiErr) {
        console.warn('Fallback atualização local Firestore:', apiErr?.message || apiErr);
      }

      if (!serverDone) {
        // Fallback: atualiza diretamente o cadastro no Firestore e informa sobre a chave de serviço para Auth
        const nowIso = new Date().toISOString();
        const auditPayload = {
          email: cleanNew,
          previousEmail: cleanOld,
          emailChangedBy: currentUser?.email || 'Administrador',
          emailChangedAt: nowIso,
          updatedAt: nowIso,
        };
        const targetId = target.uid || target.id;
        if (targetId) {
          try { await setDoc(doc(db, 'customers', targetId), auditPayload, { merge: true }); } catch {}
          const cnpjDigits = String(currentUser?.companyCnpj || '').replace(/\D/g, '');
          if (cnpjDigits) {
            try { await setDoc(doc(db, 'lojas', cnpjDigits, 'clientes', targetId), auditPayload, { merge: true }); } catch {}
          }
        }
        serverMsg = `Cadastro atualizado para ${cleanNew} no banco de dados! (Para sincronizar também o login do Firebase Auth automaticamente, adicione FIREBASE_SERVICE_ACCOUNT_JSON no Render.)`;
      }

      setEmailChangeModal(prev => ({ ...prev, loading: false, success: serverMsg }));
    } catch (err) {
      console.error('Erro ao alterar e-mail do cliente:', err);
      setEmailChangeModal(prev => ({ ...prev, loading: false, error: err?.message || 'Erro inesperado ao alterar e-mail.' }));
    }
  };


  useEffect(() => { localStorage.setItem('controle_user', JSON.stringify(currentUser)); }, [currentUser]);
  useEffect(() => { localStorage.setItem('controle_goal', JSON.stringify(salesGoal)); }, [salesGoal]);
  useEffect(() => { localStorage.setItem('controle_cart', JSON.stringify(cart)); }, [cart]);
  
  // NF-e API Settings (SaaS config)
  const [nfeSettings, setNfeSettings] = useState({ apiKey: '', companyId: '' });
  
  useEffect(() => {
    if (!currentUser || !currentUser.companyCnpj) return;
    const unsubNfeSettings = onSnapshot(doc(db, 'settings', 'nfe_config_' + currentUser.companyCnpj.replace(/\D/g, '')), (docSnap) => {
      if (docSnap.exists()) {
        setNfeSettings(docSnap.data());
      }
    });
    return () => unsubNfeSettings();
  }, [currentUser]);

  // NF-e States
  const [isNfeModalOpen, setIsNfeModalOpen] = useState(false);
  const [selectedNfeDeal, setSelectedNfeDeal] = useState(null);
  const [nfeFormData, setNfeFormData] = useState({
    cnpjDestinatario: '',
    cepDestinatario: '',
    enderecoDestinatario: '',
    cidadeDestinatario: '',
    cfop: '5102 - Venda de mercadoria adquirida ou recebida de terceiros',
    ncm: '8471.30.12'
  });
  const [isEmitindoNfe, setIsEmitindoNfe] = useState(false);
  const [isNfeListModalOpen, setIsNfeListModalOpen] = useState(false);

  // Profile Edit Modal & Dropdown States
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [tempProfile, setTempProfile] = useState({ name: '', role: '', company: '', companyCnpj: '' });

  // Dynamic Chart Data based on movements from Jan to Dec
  const getChartData = () => {
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const data = months.map(m => ({ name: m, entradas: 0, saidas: 0 }));
    
    movements.forEach(m => {
      const date = new Date(m.date);
      const monthIndex = date.getMonth(); // 0-11
      if (m.type === 'ENTRADA') {
        data[monthIndex].entradas += Number(m.quantity);
      } else if (m.type === 'SAIDA') {
        data[monthIndex].saidas += Number(m.quantity);
      }
    });
    
    return data;
  };
  const chartData = getChartData();

  // CRM Funnel Data calculation
  const getFunnelData = () => {
    const funnelStages = ['Prospecção', 'Qualificação', 'Proposta', 'Negociação'];
    // Filter active deals in funnel
    const funnelDeals = deals.filter(d => funnelStages.includes(d.status));
    
    const colors = ['#3b82f6', '#0ea5e9', '#84cc16', '#eab308'];
    
    return funnelStages.map((stage, index) => {
      const value = deals.filter(d => d.status === stage).reduce((sum, d) => sum + d.value, 0);
      const count = deals.filter(d => d.status === stage).length;
      return {
        name: stage,
        value: value > 0 ? value : 0.01, // 0.01 to force render in Recharts if 0, but usually we map values
        actualValue: value,
        count: count,
        fill: colors[index]
      };
    }).sort((a, b) => funnelStages.indexOf(a.name) - funnelStages.indexOf(b.name));
  };
  
  const funnelData = getFunnelData();
  
  const getSalesBySalesperson = () => {
    const dataMap = {};
    deals.filter(d => d.status === 'Ganho').forEach(d => {
      const seller = d.salesperson || 'Desconhecido';
      if (!dataMap[seller]) dataMap[seller] = 0;
      dataMap[seller] += d.value;
    });
    return Object.keys(dataMap).map(seller => ({
      name: seller,
      vendas: dataMap[seller]
    })).sort((a, b) => b.vendas - a.vendas);
  };
  const salesBySalespersonData = getSalesBySalesperson();
  const totalCrmValue = deals.filter(d => d.status !== 'Ganho' && d.status !== 'Perdido').reduce((acc, d) => acc + d.value, 0);
  const totalWonValue = deals.filter(d => d.status === 'Ganho').reduce((acc, d) => acc + d.value, 0);
  const totalWonCount = deals.filter(d => d.status === 'Ganho').length;
  const totalLostCount = deals.filter(d => d.status === 'Perdido').length;
  const closedCount = totalWonCount + totalLostCount;
  const winRate = closedCount > 0 ? ((totalWonCount / closedCount) * 100).toFixed(1) : 0;
  const avgTicket = totalWonCount > 0 ? (totalWonValue / totalWonCount) : 0;

  // Real financial calculations
  const wonDeals = deals.filter(d => d.status === 'Ganho');
  const receivedByPix = wonDeals.filter(d => d.paymentMethod === 'PIX').reduce((acc, d) => acc + (d.value || 0), 0);
  const receivedByCard = wonDeals.filter(d => d.paymentMethod === 'Cartão').reduce((acc, d) => acc + (d.value || 0), 0);
  const receivedByCredit = wonDeals.filter(d => d.paymentMethod === 'Crediário').reduce((acc, d) => acc + (d.value || 0), 0);
  const receivedByOther = wonDeals.filter(d => !d.paymentMethod || (d.paymentMethod !== 'PIX' && d.paymentMethod !== 'Cartão' && d.paymentMethod !== 'Crediário')).reduce((acc, d) => acc + (d.value || 0), 0);

  const totalPendingExpenses = expenses.filter(e => e.status === 'Pendente').reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const totalPaidExpenses = expenses.filter(e => e.status === 'Pago').reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

  // Filter items based on search (nome, SKU, localização, CT-e ou lote)
  const filteredItems = items.filter(item => {
    const q = searchTerm.toLowerCase();
    return (
      (item.name || '').toLowerCase().includes(q) ||
      (item.sku || '').toLowerCase().includes(q) ||
      (item.location || '').toLowerCase().includes(q) ||
      (item.cteNumber || '').toLowerCase().includes(q) ||
      (item.batchCode || '').toLowerCase().includes(q)
    );
  });

  const visibleStockAlerts = items
    .filter(i => i.quantity <= 20 && !dismissedAdminNotifIds.includes(`stock-${i.id}-${i.quantity}`))
    .sort((a, b) => a.quantity - b.quantity);
  const lowStockAlertsCount = visibleStockAlerts.length;
  const totalAdminBellCount = newOnlineSaleDeals.length + unreadClientMsgDeals.length + lowStockAlertsCount + (isAdmin ? pendingApprovals.length : 0);

  const triggerAdminDeviceNotification = ({ id, title, body, type = 'sale', dealId = null }) => {
    if (!adminPushEnabled) return;
    try {
      if (typeof window !== 'undefined' && window.GesteAndroid?.showNotification) {
        window.GesteAndroid.showNotification(id || `adm-${Date.now()}`, title, body, type);
        return;
      }
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(title, { body, icon: logo, tag: id });
        n.onclick = () => {
          window.focus();
          if (type === 'message' && dealId) {
            handleOpenClientChatFromNotif(dealId);
          } else if (type === 'sale' && dealId) {
            handleViewSaleFromNotif(dealId);
          } else {
            setShowNotifications(true);
          }
        };
      }
    } catch {}
  };

  const handleToggleAdminPush = async () => {
    // 1. Dentro do APK Android nativo (GESTE Gestão v1.2.0+)
    if (typeof window !== 'undefined' && window.GesteAndroid?.setNotificationsEnabled) {
      const next = !adminPushEnabled;
      try {
        if (currentUser?.companyCnpj && window.GesteAndroid?.setWatchedCompanyCnpj) {
          window.GesteAndroid.setWatchedCompanyCnpj(currentUser.companyCnpj);
        }
        window.GesteAndroid.setNotificationsEnabled(next);
        if (!next) {
          setAdminPushEnabled(false);
          try { localStorage.setItem('geste_admin_push', 'false'); } catch {}
        }
      } catch {}
      return;
    }

    // 2. Navegador Web (Desktop / Mobile)
    if (typeof window === 'undefined' || !('Notification' in window)) {
      alert('Seu navegador não suporta notificações do sistema. Para receber alertas fora do app no celular, instale o APK atualizado do GESTE Gestão.');
      return;
    }
    if (adminPushEnabled) {
      setAdminPushEnabled(false);
      try { localStorage.setItem('geste_admin_push', 'false'); } catch {}
      return;
    }
    try {
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm === 'granted') {
        setAdminPushEnabled(true);
        try { localStorage.setItem('geste_admin_push', 'true'); } catch {}
        new Notification('Avisos ativados no GESTE Gestão!', {
          body: 'Você será notificado sempre que houver uma nova venda online ou mensagem de cliente.',
          icon: logo
        });
      } else {
        alert('Permissão de notificações bloqueada nas configurações do navegador.');
      }
    } catch {}
  };

  // Ponte de callbacks do APK Android (GESTE Gestão v1.2.0+)
  useEffect(() => {
    window.onGesteNotificationPermissionChanged = (granted) => {
      const isOn = !!granted;
      setAdminPushEnabled(isOn);
      try { localStorage.setItem('geste_admin_push', isOn ? 'true' : 'false'); } catch {}
    };
    window.onGesteOpenNotifications = () => {
      setAdminNotifTab('todas');
      setShowNotifications(true);
    };
    return () => {
      delete window.onGesteNotificationPermissionChanged;
      delete window.onGesteOpenNotifications;
    };
  }, []);

  useEffect(() => {
    if (currentUser?.companyCnpj && typeof window !== 'undefined' && window.GesteAndroid?.setWatchedCompanyCnpj) {
      try { window.GesteAndroid.setWatchedCompanyCnpj(currentUser.companyCnpj); } catch {}
    }
  }, [currentUser?.companyCnpj]);

  const handleOpenClientChatFromNotif = (dealId) => {
    setShowNotifications(false);
    setAdminLiveMsgToast(null);
    setInternalChat({ dealId, msg: '' });
    updateDoc(doc(db, 'deals', dealId), { chatViewedByAdmin: true }).catch(console.error);
  };

  const handleViewSaleFromNotif = (dealId) => {
    setShowNotifications(false);
    setAdminLiveMsgToast(null);
    setActiveTab('pedidos');
    if (dealId) {
      updateDoc(doc(db, 'deals', dealId), { viewedByAdmin: true }).catch(console.error);
    }
  };

  const handleClearAllAdminNotifs = () => {
    const idsToDismiss = [];
    visibleOnlineSales.forEach(d => {
      idsToDismiss.push(`sale-${d.id}`);
      if (!d.viewedByAdmin) updateDoc(doc(db, 'deals', d.id), { viewedByAdmin: true }).catch(() => {});
    });
    visibleClientChats.forEach(deal => {
      const lastMsg = [...(deal.messages || [])].reverse().find(m => m.role !== 'system');
      idsToDismiss.push(`msg-${deal.id}-${lastMsg?.date || '0'}`);
      if (!deal.chatViewedByAdmin) updateDoc(doc(db, 'deals', deal.id), { chatViewedByAdmin: true }).catch(() => {});
    });
    visibleStockAlerts.forEach(i => idsToDismiss.push(`stock-${i.id}-${i.quantity}`));
    if (idsToDismiss.length === 0) return;
    setDismissedAdminNotifIds(prev => {
      const next = Array.from(new Set([...prev, ...idsToDismiss])).slice(-300);
      try { localStorage.setItem('geste_dismissed_admin_notifs', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  // Detecta NOVAS VENDAS ONLINE e NOVAS MENSAGENS DE CLIENTES em tempo real
  useEffect(() => {
    if (!currentUser) return;

    // 1. Novas compras na loja online
    newOnlineSaleDeals.forEach((deal) => {
      const dealTime = new Date(deal.date || 0).getTime();
      const key = `online-sale-${deal.id}`;
      if (dealTime > adminSessionStartRef.current && !pushedAdminMsgRef.current.has(key)) {
        pushedAdminMsgRef.current.add(key);
        const valStr = Number(deal.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const title = `Nova venda #${deal.id.slice(-6)} · R$ ${valStr}`;
        const body = `${deal.client || 'Cliente'} concluiu uma compra (${deal.paymentMethod || 'Online'}).`;
        setAdminLiveMsgToast({ type: 'sale', dealId: deal.id, title, text: body });
        triggerAdminDeviceNotification({ id: key, title, body, type: 'sale', dealId: deal.id });
      }
    });

    // 2. Novas mensagens enviadas por clientes
    unreadClientMsgDeals.forEach((deal) => {
      const lastClientMsg = [...(deal.messages || [])].reverse().find(m => m.role === 'client');
      if (!lastClientMsg) return;
      const msgTime = new Date(lastClientMsg.date || 0).getTime();
      const key = `client-msg-${deal.id}-${lastClientMsg.date}`;
      if (msgTime > adminSessionStartRef.current && !pushedAdminMsgRef.current.has(key)) {
        pushedAdminMsgRef.current.add(key);
        const sender = lastClientMsg.sender || deal.client || 'Cliente';
        const title = `Nova mensagem de ${sender}`;
        const body = lastClientMsg.text || 'Abra o GESTE Gestão para responder.';
        setAdminLiveMsgToast({ type: 'message', dealId: deal.id, title, text: body });
        triggerAdminDeviceNotification({ id: key, title, body, type: 'message', dealId: deal.id });
      }
    });
  }, [deals, currentUser?.email, adminPushEnabled]);

  useEffect(() => {
    if (!adminLiveMsgToast) return;
    const t = setTimeout(() => setAdminLiveMsgToast(null), 9000);
    return () => clearTimeout(t);
  }, [adminLiveMsgToast]);

  const totalItems = items.length;
  const totalQuantity = items.reduce((acc, curr) => acc + Number(curr.quantity), 0);
  const criticalStockItems = items.filter(i => Number(i.quantity) <= 5).length;
  const lowStockItems = items.filter(i => Number(i.quantity) > 5 && Number(i.quantity) <= 20).length;

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!newExpense.description || !newExpense.amount) return;
    const activeCnpj = currentUser?.companyCnpj || '00.000.000/0001-00';
    try {
      await addDoc(collection(db, 'expenses'), {
        ...newExpense,
        amount: Number(newExpense.amount),
        companyCnpj: activeCnpj,
        createdAt: new Date().toISOString()
      });
      setNewExpense({ description: '', amount: '', dueDate: '', status: 'Pendente' });
      setIsExpenseModalOpen(false);
    } catch(err) {
      console.error(err);
      alert('Erro ao adicionar despesa.');
    }
  };

  const handleDeleteExpense = async (id) => {
    if (!isAdmin) return alert('Permissão negada: apenas Administradores podem excluir despesas financeiras.');
    if (!window.confirm('Remover esta despesa?')) return;
    try {
      await deleteDoc(doc(db, 'expenses', id));
    } catch(err) {
      console.error(err);
    }
  };

  const handleToggleExpenseStatus = async (expense) => {
    if (!isAdmin && expense.status === 'Pago') {
      return alert('Permissão negada: apenas Administradores podem reverter despesas já pagas.');
    }
    const newStatus = expense.status === 'Pago' ? 'Pendente' : 'Pago';
    try {
      await updateDoc(doc(db, 'expenses', expense.id), { status: newStatus });
    } catch(err) {
      console.error(err);
    }
  };

  // Gestão de Equipe (exclusivo Administrador)
  const handleApproveMember = async (memberEmail, approve) => {
    if (!isAdmin) return alert('Apenas Administradores podem aprovar ou revogar acessos.');
    try {
      await updateDoc(doc(db, 'users', memberEmail), {
        approved: approve,
        approvedBy: currentUser.email,
        approvedAt: new Date().toISOString()
      });
    } catch (err) {
      console.error(err);
      alert('Erro ao atualizar status do usuário.');
    }
  };

  const handleChangeMemberRole = async (memberEmail, newRole) => {
    if (!isAdmin) return alert('Apenas Administradores podem alterar cargos.');
    if (memberEmail === currentUser.email) return alert('Você não pode alterar o seu próprio cargo aqui.');
    try {
      await updateDoc(doc(db, 'users', memberEmail), { role: newRole });
    } catch (err) {
      console.error(err);
      alert('Erro ao alterar cargo.');
    }
  };

  const handleRemoveMember = async (memberEmail) => {
    if (!isAdmin) return alert('Apenas Administradores podem remover membros.');
    if (memberEmail === currentUser.email) return alert('Você não pode remover sua própria conta.');
    if (!window.confirm(`Remover o acesso de ${memberEmail} desta empresa?`)) return;
    try {
      await deleteDoc(doc(db, 'users', memberEmail));
    } catch (err) {
      console.error(err);
      alert('Erro ao remover usuário.');
    }
  };

  useEffect(() => {
    if (activeTab === 'pedidos') {
      deals.filter(d => d.source === 'vitrine' && d.status !== 'Ganho' && d.status !== 'Perdido' && !d.viewedByAdmin).forEach(async (d) => {
        try {
          await updateDoc(doc(db, 'deals', d.id), { viewedByAdmin: true });
        } catch(e) {}
      });
    }
  }, [activeTab, deals]);

  useEffect(() => {
    if (activeTab === 'pedidos') {
      deals.filter(d => d.source === 'vitrine' && d.status !== 'Ganho' && d.status !== 'Perdido' && !d.viewedByAdmin).forEach(async (d) => {
        try {
          await updateDoc(doc(db, 'deals', d.id), { viewedByAdmin: true });
        } catch(e) {}
      });
    }
  }, [activeTab, deals]);

  const handleImportExcel = (e) => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, {type:'binary'});
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws, {header:1});
        
        if (data.length < 2) return alert('Planilha vazia ou sem dados');
        
        const headers = data[0].map(h => typeof h === 'string' ? h.toLowerCase().trim() : '');
        const skuIdx = headers.findIndex(h => h.includes('sku') || h.includes('código') || h.includes('codigo'));
        const nameIdx = headers.findIndex(h => h.includes('produto') || h.includes('nome') || h.includes('desc'));
        const priceIdx = headers.findIndex(h => h.includes('preço') || h.includes('preco') || h.includes('valor') || h.includes('custo'));
        const qtyIdx = headers.findIndex(h => h.includes('qtd') || h.includes('quantidade') || h.includes('estoque'));
        const locIdx = headers.findIndex(h => h.includes('local') || h.includes('setor'));
        
        if (skuIdx === -1 || nameIdx === -1) {
          return alert('A planilha deve conter pelo menos as colunas de "Código/SKU" e "Produto/Nome".');
        }

        let count = 0;
        const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';
        for (let i = 1; i < data.length; i++) {
          const row = data[i];
          if(!row || row.length === 0 || !row[skuIdx]) continue;
          
          const sku = String(row[skuIdx]);
          const name = String(row[nameIdx]);
          const price = priceIdx !== -1 ? Number(String(row[priceIdx]).replace(',','.')) || 0 : 0;
          const qty = qtyIdx !== -1 ? Number(row[qtyIdx]) || 0 : 0;
          const loc = locIdx !== -1 ? String(row[locIdx]) : '';
          
          const existingItem = items.find(it => it.sku === sku);
          if (!existingItem) {
            const newItemId = Date.now().toString() + Math.random().toString();
            await setDoc(doc(db, 'items', newItemId), {
              id: newItemId,
              sku,
              name,
              price,
              quantity: qty,
              location: loc,
              category: 'Outros',
              deliveryDays: 3,
              freeShipping: false,
              companyCnpj: activeCnpj,
              lastMovementDate: new Date().toISOString()
            });
            count++;
          }
        }
        alert(`${count} produtos novos importados com sucesso!`);
        e.target.value = null;
      } catch (err) {
        alert('Erro ao processar planilha: ' + err.message);
      }
    };
    reader.readAsBinaryString(file);
  };

  const publishStoreNotification = async ({ type, title, body, productId = null, couponCode = null }) => {
    try {
      const cnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';
      await addDoc(collection(db, 'notifications'), {
        type,
        title,
        body,
        companyCnpj: cnpj,
        companyName: currentUser?.company || 'GESTE Loja',
        productId,
        couponCode,
        createdAt: new Date().toISOString(),
        createdAtMs: Date.now()
      });
    } catch (err) {
      console.error('Erro ao publicar notificação da loja:', err);
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();
    const cleanLocation = String(newItem.location || '').trim();
    const cleanBatch = String(newItem.batchCode || '').trim();
    const { transferReason: _ignoredReason, ...restNewItem } = newItem;
    const item = {
      ...restNewItem,
      id: Date.now().toString(),
      quantity: Number(newItem.quantity),
      price: Number(newItem.price),
      location: cleanLocation,
      batchCode: cleanBatch,
      allowDelivery: newItem.allowDelivery !== false,
      allowPickup: newItem.allowPickup !== false,
      locationHistory: (cleanLocation || cleanBatch)
        ? [{
            fromLocation: 'Cadastro Inicial',
            toLocation: cleanLocation || 'Não informada',
            batchCode: cleanBatch,
            reason: 'Entrada inicial em estoque',
            user: currentUser.name,
            date: nowIso,
          }]
        : [],
      deliveryDays: Number(newItem.deliveryDays || 2),
      description: String(newItem.description || '').trim(),
      specifications: sanitizeSpecifications(newItem.specifications),
      includesService: false,
      serviceName: '',
      serviceDescription: '',
      serviceDuration: '',
      servicePrice: 0,
      servicePaymentOnSpot: false,
      lastMovementDate: nowIso,
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00'
    };
    await setDoc(doc(db, 'items', item.id), item);
    
    // Log movement (com localização e lote para rastreabilidade)
    const movement = {
      id: Date.now().toString(),
      sku: item.sku,
      itemName: item.name,
      type: 'ENTRADA',
      quantity: item.quantity,
      date: nowIso,
      user: currentUser.name,
      reason: `Cadastro Inicial${cleanLocation ? ` · Local: ${cleanLocation}` : ''}${cleanBatch ? ` · Lote: ${cleanBatch}` : ''}`,
      toLocation: cleanLocation,
      batchCode: cleanBatch,
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00'
    };
    await setDoc(doc(db, 'movements', movement.id), movement);

    publishStoreNotification({
      type: 'product',
      title: 'Novo produto na loja!',
      body: `${item.name} chegou por R$ ${Number(item.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.includesService ? ` (${item.serviceName || 'Com serviço incluso'})` : ''}. Confira agora!`,
      productId: item.id
    });

    setIsModalOpen(false);
    setNewItem(EMPTY_PRODUCT_FORM);

  };

  const handleDelete = async (id, skipConfirm = false) => {
    if (!skipConfirm && !window.confirm('Deseja realmente excluir este produto do estoque?')) return;
    try {
      await deleteDoc(doc(db, 'items', id));
    } catch (err) {
      console.error('Erro ao excluir produto:', err);
      alert('Não foi possível excluir este produto: ' + (err?.message || 'verifique sua permissão.'));
    }
  };

  const handleAddCompany = async (e) => {
    e.preventDefault();
    if (!newCompany.name || !newCompany.cnpj) return;
    const company = {
      id: Date.now().toString(),
      name: newCompany.name,
      cnpj: newCompany.cnpj
    };
    await setDoc(doc(db, 'companies', company.id), company);
    setNewCompany({ name: '', cnpj: '' });

  };

  const handleDeleteCompany = async (id) => {
    await deleteDoc(doc(db, 'companies', id));

  };

  const handleAddDevService = async (e) => {
    e.preventDefault();
    if (!newDevService.title || !newDevService.value || !newDevService.dueDate) {
      alert("Preencha todos os campos.");
      return;
    }
    const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';
    try {
      await addDoc(collection(db, 'devServices'), {
        title: newDevService.title,
        value: Number(newDevService.value),
        dueDate: newDevService.dueDate,
        status: newDevService.status,
        companyCnpj: activeCnpj,
        createdAt: new Date().toISOString()
      });
      setIsDevModalOpen(false);
      setNewDevService({ title: '', value: '', dueDate: '', status: 'Pendente' });
    } catch (err) {
      console.error(err);
      alert('Erro ao adicionar serviço.');
    }
  };

  const deleteDevService = async (id) => {
    if (window.confirm("Deseja realmente excluir este serviço?")) {
      await deleteDoc(doc(db, 'devServices', id));
    }
  };

  // Abrir Ordem de Serviço Presencial (salva o cliente automaticamente na base + cria a OS)
  const handleCreateManualServiceOrder = async (e) => {
    e.preventDefault();
    const custName = (newServiceOrder.customerName || '').trim();
    const custPhone = (newServiceOrder.customerPhone || '').trim();
    const svcName = (newServiceOrder.serviceName || '').trim();
    if (!custName || !custPhone || !svcName) {
      alert('Preencha pelo menos Nome do Cliente, Telefone/WhatsApp e Serviço Ofertado.');
      return;
    }

    setIsSavingServiceOrder(true);
    try {
      const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';
      const companyDigits = activeCnpj.replace(/\D/g, '');
      const nowIso = new Date().toISOString();
      const osId = `OS-${Date.now()}`;
      const osNumber = `OS-${String(Date.now()).slice(-6)}`;
      const phoneDigits = custPhone.replace(/\D/g, '');
      // 1) Se informou E-mail + Senha, cria a conta real do cliente no portal da loja (Firebase Auth + Cofre AES-256)
      const cleanEmail = (newServiceOrder.customerEmail || '').trim().toLowerCase();
      const cleanCustPass = (newServiceOrder.customerPassword || '').trim();
      let portalAccountCreated = false;
      let portalAccountUid = '';

      if (cleanEmail && cleanCustPass) {
        if (cleanCustPass.length < 6) {
          alert('A senha escolhida pelo cliente para acessar o portal precisa ter no mínimo 6 caracteres.');
          setIsSavingServiceOrder(false);
          return;
        }
        try {
          const fbUser = auth.currentUser;
          if (fbUser) {
            const idToken = await fbUser.getIdToken(true);
            const accRes = await fetch('https://geste.app.br/api/admin/create-customer-account', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                name: custName,
                email: cleanEmail,
                password: cleanCustPass,
                phone: custPhone,
                cpf: newServiceOrder.customerCpf || '',
                address: (newServiceOrder.customerAddress || '').trim(),
                companyCnpj: activeCnpj,
                companyName: currentUser?.company || '',
              }),
            });
            const accData = await accRes.json().catch(() => ({}));
            if (accRes.ok && accData.ok && accData.uid) {
              portalAccountUid = accData.uid;
              portalAccountCreated = true;
            } else {
              alert('Aviso ao criar acesso do cliente: ' + (accData.error || 'verifique os dados e tente novamente.'));
              setIsSavingServiceOrder(false);
              return;
            }
          }
        } catch (accErr) {
          console.warn('Aviso ao criar conta do cliente presencial:', accErr);
        }
      }

      // Salva ou atualiza o cliente presencial automaticamente na base da empresa
      const existingCustomer = customers.find(c =>
        (cleanEmail && (c.email || '').toLowerCase() === cleanEmail) ||
        (phoneDigits && String(c.phone || '').replace(/\D/g, '') === phoneDigits)
      );
      const customerDocId = portalAccountUid || existingCustomer?.uid || existingCustomer?.id || `presencial_${phoneDigits || Date.now()}`;
      const customerPayload = {
        uid: customerDocId,
        name: custName,
        phone: custPhone,
        email: cleanEmail || existingCustomer?.email || '',
        cpfMasked: newServiceOrder.customerCpf ? maskCpfDisplay(newServiceOrder.customerCpf) : (existingCustomer?.cpfMasked || ''),
        address: (newServiceOrder.customerAddress || '').trim() || existingCustomer?.address || '',
        cnpj: activeCnpj,
        companyName: currentUser?.company || '',
        source: existingCustomer?.source || 'presencial_os',
        updatedAt: nowIso,
        createdAt: existingCustomer?.createdAt || nowIso,
      };
      if (!portalAccountCreated) {
        try {
          await setDoc(doc(db, 'customers', customerDocId), customerPayload, { merge: true });
          if (companyDigits) {
            await setDoc(doc(db, 'lojas', companyDigits, 'clientes', customerDocId), customerPayload, { merge: true });
          }
        } catch (custErr) {
          console.warn('Aviso ao salvar cliente presencial:', custErr?.message || custErr);
        }
      }

      // 2) Se escolheu produto do catálogo e marcou dar baixa, deduz 1 unidade
      const selectedItem = newServiceOrder.selectedProductId
        ? items.find(i => i.id === newServiceOrder.selectedProductId)
        : null;
      if (selectedItem && newServiceOrder.deductStock && Number(selectedItem.quantity || 0) > 0) {
        try {
          await updateDoc(doc(db, 'items', selectedItem.id), {
            quantity: Math.max(0, Number(selectedItem.quantity || 0) - 1),
            sold: Number(selectedItem.sold || 0) + 1,
            lastMovementDate: nowIso,
          });
          await setDoc(doc(db, 'movements', `${Date.now()}_os`), {
            id: `${Date.now()}_os`,
            sku: selectedItem.sku,
            type: 'SAIDA',
            quantity: 1,
            date: nowIso,
            user: currentUser?.name || 'Equipe',
            reason: `Ordem de Serviço ${osNumber} (${custName})`,
            companyCnpj: activeCnpj,
          });
        } catch (stockErr) {
          console.warn('Aviso ao dar baixa no estoque pela OS:', stockErr);
        }
      }

      // 3) Grava a Ordem de Serviço em service_orders (com Senha sequencial do dia + Unidade + Relatório Técnico)
      const totalNum = Number(newServiceOrder.totalValue || 0);
      const targetDate = newServiceOrder.scheduledDate || new Date().toISOString().slice(0, 10);
      const sameDayCount = serviceOrders.filter(o => (o.scheduledDate || '').slice(0, 10) === targetDate).length;
      const queueTicket = `S-${String(sameDayCount + 1).padStart(3, '0')}`;
      const osDoc = {
        id: osId,
        osNumber,
        queueTicket,
        companyCnpj: activeCnpj,
        origin: 'Presencial',
        status: newServiceOrder.status || 'Agendada',
        paymentMethod: newServiceOrder.paymentMethod || 'Pagamento na Hora',
        paymentStatus: newServiceOrder.paymentStatus || 'A Receber na Hora',
        customerUid: customerDocId,
        customerName: custName,
        customerPhone: custPhone,
        customerEmail: cleanEmail,
        customerCpf: newServiceOrder.customerCpf ? maskCpfDisplay(newServiceOrder.customerCpf) : '',
        customerAddress: (newServiceOrder.customerAddress || '').trim(),
        unitName: (newServiceOrder.unitName || '').trim(),
        productId: selectedItem?.id || '',
        productSku: selectedItem?.sku || '',
        productName: (newServiceOrder.productName || selectedItem?.name || '').trim() || 'Serviço Avulso',
        serviceName: svcName,
        serviceDetails: (newServiceOrder.serviceDetails || '').trim(),
        serviceReport: (newServiceOrder.serviceReport || '').trim(),
        scheduledDate: targetDate,
        scheduledTime: newServiceOrder.scheduledTime || '',
        totalValue: totalNum,
        technician: (newServiceOrder.technician || currentUser?.name || '').trim(),
        salesperson: currentUser?.name || 'Atendimento Presencial',
        createdBy: currentUser?.email || '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(db, 'service_orders', osId), osDoc);

      setIsNewServiceOrderModalOpen(false);
      setNewServiceOrder(EMPTY_SERVICE_ORDER);
      alert(
        portalAccountCreated
          ? `Ordem de Serviço ${osNumber} (Senha ${queueTicket}) aberta com sucesso!\n\nConta de acesso criada para "${custName}" (${cleanEmail}) — o cliente já pode entrar no portal da loja (${effectiveCompanySlug}.geste.app.br) com o e-mail e senha escolhidos para acompanhar o serviço!`
          : `Ordem de Serviço ${osNumber} (Senha ${queueTicket}) aberta com sucesso! Cliente "${custName}" salvo na base da loja.`
      );
    } catch (err) {
      console.error('Erro ao criar Ordem de Serviço:', err);
      alert('Não foi possível abrir a Ordem de Serviço agora: ' + (err?.message || 'verifique sua conexão.'));
    } finally {
      setIsSavingServiceOrder(false);
    }
  };

  // Salva Unidades, Tipos de Serviço e Horários Disponíveis na empresa (liberado para Administrador E Vendedor)
  const saveCompanyServiceSettings = async (patch) => {
    const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '';
    const cnpjDigits = activeCnpj.replace(/\D/g, '');
    const primaryDocId = tenantCompanyRecord?.id || cnpjDigits;
    if (!primaryDocId) {
      alert('CNPJ da empresa não encontrado. Atualize seu perfil primeiro.');
      return;
    }
    setIsSavingServiceSettings(true);
    try {
      const payload = {
        ...patch,
        cnpj: tenantCompanyRecord?.cnpj || activeCnpj,
        name: tenantCompanyRecord?.name || currentUser?.company || '',
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'companies', primaryDocId), payload, { merge: true });
      if (cnpjDigits && cnpjDigits !== primaryDocId) {
        await setDoc(doc(db, 'companies', cnpjDigits), payload, { merge: true }).catch(() => {});
      }
    } catch (err) {
      console.error('Erro ao salvar configurações de serviços:', err);
      alert('Não foi possível salvar agora: ' + (err?.message || 'tente novamente.'));
    } finally {
      setIsSavingServiceSettings(false);
    }
  };

  // Salva o detalhamento do que foi feito no material ("Relatório do Serviço")
  const handleSaveServiceReport = async (e) => {
    e.preventDefault();
    if (!serviceReportModal?.os?.id) return;
    setServiceReportModal(prev => ({ ...prev, saving: true }));
    try {
      await updateDoc(doc(db, 'service_orders', serviceReportModal.os.id), {
        serviceReport: (serviceReportModal.reportText || '').trim(),
        updatedAt: new Date().toISOString(),
      });
      setServiceReportModal(null);
    } catch (err) {
      console.error('Erro ao salvar relatório da OS:', err);
      alert('Não foi possível salvar o relatório do serviço.');
      setServiceReportModal(prev => (prev ? { ...prev, saving: false } : null));
    }
  };

  const handleUpdateServiceOrderStatus = async (os, nextStatus, nextPaymentStatus = null) => {
    try {
      const updates = {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      if (nextPaymentStatus) {
        updates.paymentStatus = nextPaymentStatus;
        if (nextPaymentStatus === 'Pago') {
          updates.paidAt = new Date().toISOString();
        }
      }
      await updateDoc(doc(db, 'service_orders', os.id), updates);
    } catch (err) {
      console.error('Erro ao atualizar OS:', err);
      alert('Não foi possível atualizar o status da Ordem de Serviço.');
    }
  };

  const handleDeleteServiceOrder = async (osId) => {
    if (!isAdmin) return alert('Apenas Administradores podem excluir Ordens de Serviço.');
    if (!window.confirm('Deseja realmente excluir esta Ordem de Serviço?')) return;
    try {
      await deleteDoc(doc(db, 'service_orders', osId));
    } catch (err) {
      console.error('Erro ao excluir OS:', err);
      alert('Erro ao excluir Ordem de Serviço.');
    }
  };

  const handleUpdateDevStatus = async (id, newStatus) => {
    await updateDoc(doc(db, 'devServices', id), { status: newStatus });
  };

  const handleUpdateQuantity = async (id, delta, type = delta > 0 ? 'ENTRADA' : 'SAIDA', reason = delta > 0 ? 'Entrada manual' : 'Saída manual') => {
    const item = items.find(i => i.id === id);
    if (!item) return;
    
    const newQuantity = Number(item.quantity) + delta;
    const date = new Date().toISOString();

    await setDoc(doc(db, 'items', id), { ...item, quantity: newQuantity, lastMovementDate: date });

    // Log movement
    const movement = {
      id: Date.now().toString(),
      sku: item.sku,
      type: type,
      quantity: Math.abs(delta),
      date: date,
      user: currentUser.name,
      reason: reason,
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00'
    };
    await setDoc(doc(db, 'movements', movement.id), movement);
  };

  const QUICK_SPEC_PRESETS = ['Marca', 'Modelo', 'Cor', 'Material', 'Voltagem', 'Dimensões', 'Peso', 'Garantia'];
  const renderProductSpecsAndServiceFields = (formState, setFormState, prefix) => {
    const specs = Array.isArray(formState.specifications) ? formState.specifications : [];
    const addSpecRow = (presetLabel = '') => {
      setFormState(prev => ({
        ...prev,
        specifications: [...(Array.isArray(prev.specifications) ? prev.specifications : []), { label: presetLabel, value: '' }]
      }));
    };
    const updateSpecRow = (index, field, val) => {
      setFormState(prev => {
        const list = [...(Array.isArray(prev.specifications) ? prev.specifications : [])];
        list[index] = { ...list[index], [field]: val };
        return { ...prev, specifications: list };
      });
    };
    const removeSpecRow = (index) => {
      setFormState(prev => ({
        ...prev,
        specifications: (Array.isArray(prev.specifications) ? prev.specifications : []).filter((_, i) => i !== index)
      }));
    };

    return (
      <>
        {/* Descrição & Ficha Técnica / Características */}
        <div style={{ gridColumn: '1 / -1', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', marginTop: '0.25rem', marginBottom: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>Características e Ficha Técnica</div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Aparece organizada como tabela técnica na página do produto na loja virtual.</div>
            </div>
            <button
              type="button"
              onClick={() => addSpecRow('')}
              style={{ background: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', borderRadius: '8px', padding: '0.38rem 0.75rem', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
            >
              + Adicionar característica
            </button>
          </div>

          <div className="form-group" style={{ marginBottom: '0.75rem' }}>
            <label style={{ fontSize: '0.78rem' }}>Descrição resumida (opcional)</label>
            <textarea
              rows={2}
              placeholder="Descreva diferenciais, uso recomendado ou observações importantes do produto..."
              value={formState.description || ''}
              onChange={e => setFormState(prev => ({ ...prev, description: e.target.value }))}
              style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.84rem', fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.65rem' }}>
            {QUICK_SPEC_PRESETS.map(preset => (
              <button
                key={preset}
                type="button"
                onClick={() => addSpecRow(preset)}
                style={{ fontSize: '0.71rem', fontWeight: 700, background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa', borderRadius: '999px', padding: '0.2rem 0.6rem', cursor: 'pointer' }}
              >
                + {preset}
              </button>
            ))}
          </div>

          {specs.length === 0 ? (
            <div style={{ fontSize: '0.77rem', color: '#64748b', background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '8px', padding: '0.65rem 0.8rem', textAlign: 'center' }}>
              Nenhuma característica adicionada ainda. Clique nos atalhos acima ou em "+ Adicionar característica".
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {specs.map((spec, idx) => (
                <div key={`${prefix}-spec-${idx}`} style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr auto', gap: '0.45rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Ex: Voltagem"
                    value={spec.label}
                    onChange={e => updateSpecRow(idx, 'label', e.target.value)}
                    style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.82rem' }}
                  />
                  <input
                    type="text"
                    placeholder="Ex: Bivolt 110/220V"
                    value={spec.value}
                    onChange={e => updateSpecRow(idx, 'value', e.target.value)}
                    style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.82rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => removeSpecRow(idx)}
                    title="Remover característica"
                    style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.45rem 0.65rem', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </>
    );
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editItem) return;
    
    const nowIso = new Date().toISOString();
    const activeCnpj = currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00';

    // Check if quantity changed to log a movement
    const delta = Number(editFormData.quantity) - editItem.quantity;
    if (delta !== 0) {
       const type = delta > 0 ? 'ENTRADA' : 'SAIDA';
       handleUpdateQuantity(editItem.id, delta, type, 'Edição Manual');
    }

    const prevLocation = String(editItem.location || '').trim();
    const nextLocation = String(editFormData.location || '').trim();
    const prevBatch = String(editItem.batchCode || '').trim();
    const cleanBatch = String(editFormData.batchCode || '').trim();
    const cleanTransferReason = String(editFormData.transferReason || '').trim();

    const locationChanged = prevLocation.toLowerCase() !== nextLocation.toLowerCase();
    const batchChanged = Boolean(cleanBatch) && cleanBatch !== prevBatch;

    const prevHistory = Array.isArray(editItem.locationHistory) ? editItem.locationHistory : [];
    const nextHistory = (locationChanged || batchChanged)
      ? [
          {
            fromLocation: prevLocation || 'Sem localização',
            toLocation: nextLocation || 'Sem localização',
            batchCode: cleanBatch,
            reason: cleanTransferReason || (locationChanged ? 'Troca de localidade' : 'Atualização de lote'),
            user: currentUser.name || currentUser.email || 'Equipe',
            date: nowIso,
          },
          ...prevHistory,
        ].slice(0, 30)
      : prevHistory;

    const { transferReason: _omitTransferReason, ...cleanEditForm } = editFormData;
    const updatedItem = {
      ...editItem,
      ...cleanEditForm,
      location: nextLocation,
      batchCode: cleanBatch,
      allowDelivery: editFormData.allowDelivery !== false,
      allowPickup: editFormData.allowPickup !== false,
      locationHistory: nextHistory,
      lastMovementDate: (locationChanged || batchChanged || delta !== 0) ? nowIso : (editItem.lastMovementDate || nowIso),
      price: Number(editFormData.price),
      quantity: Number(editFormData.quantity),
      deliveryDays: Number(editFormData.deliveryDays || 2),
      description: String(editFormData.description || '').trim(),
      specifications: sanitizeSpecifications(editFormData.specifications),
      includesService: false,
      serviceName: '',
      serviceDescription: '',
      serviceDuration: '',
      servicePrice: 0,
      servicePaymentOnSpot: false,
    };
    
    await setDoc(doc(db, 'items', editItem.id), updatedItem);

    // Registra automaticamente a transferência / lote no Histórico de Movimentações
    if (locationChanged || batchChanged) {
      const reasonParts = [
        locationChanged
          ? `Troca de Localidade: ${prevLocation || 'Não informada'} → ${nextLocation || 'Não informada'}`
          : `Lote Atualizado (${nextLocation || 'Estoque'})`,
      ];
      if (cleanBatch) reasonParts.push(`Lote: ${cleanBatch}`);
      if (cleanTransferReason) reasonParts.push(`Obs.: ${cleanTransferReason}`);

      const transferMov = {
        id: `TRF-${Date.now()}`,
        sku: updatedItem.sku,
        itemName: updatedItem.name,
        type: 'TRANSFERENCIA',
        quantity: Number(updatedItem.quantity || 0),
        date: nowIso,
        user: currentUser.name || currentUser.email || 'Equipe',
        reason: reasonParts.join(' · '),
        fromLocation: prevLocation || 'Não informada',
        toLocation: nextLocation || 'Não informada',
        batchCode: cleanBatch,
        transferNote: cleanTransferReason,
        companyCnpj: activeCnpj,
      };
      await setDoc(doc(db, 'movements', transferMov.id), transferMov);
    }
    
    setIsEditModalOpen(false);
    setEditItem(null);
    alert(
      locationChanged
        ? `Produto atualizado! A troca de localidade (${prevLocation || 'Anterior'} → ${nextLocation}) foi registrada no Histórico de Movimentações.`
        : 'Produto editado com sucesso!'
    );
  };

  const handleAddOfferSubmit = async (e) => {
    e.preventDefault();
    if (!offerFormData.itemId || offerFormData.offerPrice <= 0 || offerFormData.hours <= 0) return;
    
    const targetItem = items.find(i => i.id === offerFormData.itemId);
    if (!targetItem) return;

    const offerEndsAt = new Date(Date.now() + offerFormData.hours * 3600 * 1000).toISOString();
    
    const updatedItem = {
      ...targetItem,
      price: Number(offerFormData.offerPrice),
      originalPrice: targetItem.originalPrice || targetItem.price,
      isOffer: true,
      offerEndsAt: offerEndsAt
    };
    
    await setDoc(doc(db, 'items', targetItem.id), updatedItem);
    publishStoreNotification({
      type: 'offer',
      title: `Oferta Relâmpago: ${targetItem.name}`,
      body: `De R$ ${Number(updatedItem.originalPrice || targetItem.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} por R$ ${Number(updatedItem.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} por ${offerFormData.hours}h!`,
      productId: targetItem.id
    });
    setIsOfferModalOpen(false);
    setOfferFormData({ itemId: '', offerPrice: 0, hours: 24 });
    alert('Oferta relâmpago adicionada com sucesso!');
  };

  const handleRemoveOffer = async (item) => {
    if (!window.confirm(`Retirar oferta do produto "${item.name}"? O preço voltará para R$ ${Number(item.originalPrice || item.price).toLocaleString('pt-BR', {minimumFractionDigits: 2})}.`)) return;
    const updatedItem = {
      ...item,
      price: item.originalPrice || item.price,
      isOffer: false,
      offerEndsAt: null,
      originalPrice: null
    };
    await setDoc(doc(db, 'items', item.id), updatedItem);
    alert('Oferta retirada com sucesso!');
  };

  const handleSendBirthday = async (customer) => {
    // Gerar Cupom
    const couponCode = `ANIVERSARIO${Math.floor(1000 + Math.random() * 9000)}`;
    const newCoup = {
      id: Date.now().toString(),
      code: couponCode,
      discount: Number(birthdayDiscount),
      expireDays: 7, // expira em 7 dias
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00',
      usageLimit: 1,
      usedCount: 0,
      targetCpf: customer.cpf
    };
    await setDoc(doc(db, 'coupons', newCoup.id), newCoup);

    // Substituir template
    const msg = birthdayMessageTemplate
      .replace('{nome}', customer.name.split(' ')[0])
      .replace('{cupom}', couponCode)
      .replace('{desconto}', birthdayDiscount);

    // Abrir WhatsApp
    const phone = customer.phone ? customer.phone.replace(/\D/g, '') : '';
    if (phone) {
      window.open(`https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`, '_blank');
    } else {
      alert('Cliente sem telefone cadastrado.');
    }
  };

  const handleCpfChange = (e) => {
    let value = e.target.value.replace(/\D/g, ''); // Remove tudo que não é dígito
    if (value.length > 11) value = value.slice(0, 11);
    
    // Aplica a máscara
    value = value.replace(/(\d{3})(\d)/, '$1.$2');
    value = value.replace(/(\d{3})(\d)/, '$1.$2');
    value = value.replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    
    setLoginData({...loginData, cpf: value});
  };

  const handleAddCoupon = async (e) => {
    e.preventDefault();
    if (!newCoupon.code) return;
    
    try {
      let finalExpireDate = new Date();
      if (newCoupon.expireDate) {
        finalExpireDate = new Date(newCoupon.expireDate);
        finalExpireDate.setHours(23, 59, 59, 999);
      } else {
        finalExpireDate.setDate(finalExpireDate.getDate() + 30);
      }
      
      await addDoc(collection(db, 'coupons'), {
        code: newCoupon.code.toUpperCase(),
        discount: Number(newCoupon.discount),
        expireDate: finalExpireDate.toISOString(),
        minPurchaseValue: newCoupon.minPurchaseValue ? Number(newCoupon.minPurchaseValue) : 0,
        usageLimit: newCoupon.usageLimit ? Number(newCoupon.usageLimit) : null,
        usedCount: 0,
        companyCnpj: currentUser.companyCnpj
      });
      publishStoreNotification({
        type: 'coupon',
        title: `Cupom ${newCoupon.code.toUpperCase()} liberado!`,
        body: `Aproveite ${Number(newCoupon.discount)}% de desconto usando o código ${newCoupon.code.toUpperCase()} na sua compra.`,
        couponCode: newCoupon.code.toUpperCase()
      });
      setIsCouponModalOpen(false);
      setNewCoupon({ code: '', discount: 10, expireDate: '', minPurchaseValue: 0, usageLimit: '' });
      alert('Cupom cadastrado com sucesso!');
    } catch (e) {
      console.error(e);
      alert('Erro ao cadastrar cupom');
    }
  };

  const handleCnpjChange = (e) => {
    let value = e.target.value.replace(/\D/g, ''); // Remove non-digits
    if (value.length > 14) value = value.slice(0, 14);
    
    // Aplica a máscara XX.XXX.XXX/XXXX-XX
    value = value.replace(/^(\d{2})(\d)/, '$1.$2');
    value = value.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
    value = value.replace(/\.(\d{3})(\d)/, '.$1/$2');
    value = value.replace(/(\d{4})(\d)/, '$1-$2');
    
    setCurrentUser({...currentUser, cnpj: value});
  };

  const handlePhoneChangeAdmin = (e) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);
    value = value.replace(/^(\d{2})(\d)/g, '($1) $2');
    value = value.replace(/(\d)(\d{4})$/, '$1-$2');
    setLoginData({...loginData, phone: value});
  };

  const sendBrandedPasswordResetEmail = async (targetEmail, resetUrl, appTitle = 'GESTE Gestão') => {
    const resetHtml = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #1F2937; max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E5E7EB; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);">
        <div style="background: linear-gradient(135deg, #FF921C 0%, #ECA427 100%); padding: 28px 24px; text-align: center; color: #ffffff;">
          <img src="https://adm.geste.app.br/favicon.jpg" alt="GESTE" style="width: 68px; height: 68px; border-radius: 16px; border: 3px solid rgba(255,255,255,0.85); margin-bottom: 10px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);" />
          <h1 style="margin: 0; font-size: 23px; font-weight: 800; letter-spacing: -0.01em;">${appTitle}</h1>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.95;">Redefinição Segura de Senha</p>
        </div>
        <div style="padding: 28px 28px 24px;">
          <p style="font-size: 15px; color: #111827; margin-top: 0;">Olá,</p>
          <p style="font-size: 14.5px; line-height: 1.6; color: #374151;">
            Recebemos uma solicitação para criar uma nova senha de acesso à sua conta <strong>${targetEmail}</strong> no <strong>${appTitle}</strong>.
          </p>
          <div style="text-align: center; margin: 26px 0;">
            <a href="${resetUrl}" style="display: inline-block; background: linear-gradient(135deg, #FF921C 0%, #EA580C 100%); color: #ffffff; text-decoration: none; font-weight: 800; font-size: 15px; padding: 14px 30px; border-radius: 12px; box-shadow: 0 6px 16px rgba(255, 146, 28, 0.35);">
              Redefinir Minha Senha Agora
            </a>
          </div>
          <div style="background: #FFF7ED; border: 1px solid #FED7AA; border-radius: 12px; padding: 14px 16px; margin-bottom: 18px;">
            <div style="font-size: 12.5px; font-weight: 700; color: #9A3412; margin-bottom: 4px;">Acesso automático após salvar</div>
            <div style="font-size: 12.5px; color: #7C2D12; line-height: 1.5;">
              Assim que você digitar e salvar sua nova senha na tela do GESTE, o sistema validará a alteração e entrará automaticamente na sua conta.
            </div>
          </div>
          <p style="font-size: 12px; color: #6B7280; line-height: 1.5; margin-bottom: 0;">
            Se você não solicitou essa troca de senha, basta ignorar este e-mail com segurança — sua senha atual continuará protegida e inalterada.
          </p>
        </div>
        <div style="background: #F8FAFC; border-top: 1px solid #E5E7EB; padding: 14px 20px; text-align: center; font-size: 11.5px; color: #94A3B8;">
          GESTE • Sistema de Gestão, Estoque e Loja Online &copy; ${new Date().getFullYear()}
        </div>
      </div>
    `;
    await sendAdminEmailPreferServer({
      to: targetEmail,
      subject: `Redefinir sua senha de acesso — ${appTitle}`,
      html: resetHtml,
      fromName: appTitle,
    });
  };

  const resolveStaffProfileByEmail = async (cleanEmail, rawTrimmedEmail, uid) => {
    let userData = null;
    try {
      const lowerSnap = await getDoc(doc(db, 'users', cleanEmail));
      if (lowerSnap.exists()) {
        userData = lowerSnap.data();
      } else if (rawTrimmedEmail && rawTrimmedEmail !== cleanEmail) {
        const rawSnap = await getDoc(doc(db, 'users', rawTrimmedEmail));
        if (rawSnap.exists()) userData = rawSnap.data();
      }
    } catch (docErr) {
      console.warn('Leitura direta de users/{email}:', docErr?.code || docErr);
    }
    if (!userData) {
      try {
        const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) userData = qSnap.docs[0].data();
      } catch (qErr) {
        console.warn('Query users por email:', qErr?.code || qErr);
      }
    }
    if (!userData && uid) {
      try {
        const clientSnap = await getDoc(doc(db, 'clientes', uid));
        if (clientSnap.exists()) {
          return { __isStoreCustomerOnly: true, data: clientSnap.data() };
        }
      } catch {}
    }
    return userData;
  };

  const handleConfirmBrandedPasswordReset = async (newPwd) => {
    if (!passwordResetChallenge?.oobCode) return;

    setIsConfirmingReset(true);
    setPasswordResetChallenge(prev => prev ? { ...prev, errorMsg: '' } : prev);
    try {
      const targetEmail = (passwordResetChallenge.email || '').trim().toLowerCase();
      await confirmPasswordReset(auth, passwordResetChallenge.oobCode, newPwd);

      // Entra automaticamente após confirmar a nova senha!
      try { await signOut(auth); } catch {}
      const cred = await signInWithEmailAndPassword(auth, targetEmail, newPwd);

      // Salva dica mascarada (apenas 2 primeiros caracteres + ******) sem armazenar a senha real
      const hint = makePasswordHint(newPwd);
      try {
        await setDoc(doc(db, 'users', targetEmail), {
          passwordHint: hint,
          passwordUpdatedAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        }, { merge: true });
      } catch {}

      const profile = await resolveStaffProfileByEmail(targetEmail, targetEmail, cred.user.uid);
      try { window.history.replaceState({}, '', '/'); } catch {}

      if (profile && !profile.__isStoreCustomerOnly) {
        setPasswordResetChallenge({
          status: 'success',
          oobCode: '',
          email: targetEmail,
          errorMsg: '',
          successMsg: `Sua nova senha para ${targetEmail} foi confirmada! Redirecionando automaticamente para o seu painel...`,
        });
        setTimeout(() => {
          setPasswordResetChallenge(null);
          setCurrentUser({ ...profile, email: targetEmail, companyCnpj: profile.companyCnpj || '00.000.000/0001-00' });
        }, 1200);
      } else if (profile?.__isStoreCustomerOnly) {
        setPasswordResetChallenge({
          status: 'success',
          oobCode: '',
          email: targetEmail,
          errorMsg: '',
          successMsg: `Sua nova senha foi salva! Esta conta (${targetEmail}) é de cliente da GESTE Loja (geste.app.br).`,
        });
      } else {
        setLoginData(prev => ({ ...prev, email: targetEmail, password: '' }));
        setPasswordResetChallenge({
          status: 'success',
          oobCode: '',
          email: targetEmail,
          errorMsg: '',
          successMsg: `Sua nova senha foi salva com sucesso para ${targetEmail}! Clique abaixo para acessar o sistema.`,
        });
      }
    } catch (err) {
      console.error('Erro ao confirmar nova senha:', err);
      let msg = `Não foi possível salvar a nova senha (${err.code || err.message}).`;
      let nextStatus = 'ready';
      if (err.code === 'auth/expired-action-code' || err.code === 'auth/invalid-action-code') {
        msg = 'Este link expirou ou já foi usado. Volte para a tela de acesso e solicite um novo link.';
        nextStatus = 'invalid';
      } else if (err.code === 'auth/weak-password') {
        msg = 'Escolha uma senha mais forte com pelo menos 6 caracteres.';
      }
      setPasswordResetChallenge(prev => prev ? { ...prev, status: nextStatus, errorMsg: msg } : prev);
    } finally {
      setIsConfirmingReset(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    const cleanEmail = (loginData.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      setAuthFeedback({
        type: 'error',
        title: 'Informe seu e-mail primeiro',
        text: 'Digite seu e-mail cadastrado no campo "E-mail" acima e toque novamente em "Esqueci minha senha".'
      });
      return;
    }
    setIsSendingReset(true);
    setAuthFeedback(null);
    try {
      // 1) Tenta gerar o link oficial pelo servidor para enviar o e-mail 100% personalizado GESTE (cores + logo + login automático)
      let sentBranded = false;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch('https://geste.app.br/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, appOrigin: window.location.origin }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        const data = await res.json();
        if (res.status === 404 && data?.code === 'auth/user-not-found') {
          setAuthFeedback({
            type: 'error',
            title: 'E-mail não cadastrado',
            text: `Não encontramos nenhuma conta cadastrada com o e-mail "${cleanEmail}". Verifique se digitou corretamente ou crie sua conta na aba "Cadastrar".`
          });
          setIsSendingReset(false);
          return;
        }
        if (res.ok && data?.ok && data?.resetUrl) {
          await sendBrandedPasswordResetEmail(cleanEmail, data.resetUrl, 'GESTE Gestão');
          sentBranded = true;
        }
      } catch (apiErr) {
        console.warn('Fallback para e-mail padrão Firebase:', apiErr?.message || apiErr);
      }

      // 2) Fallback seguro caso o servidor ainda não esteja com FIREBASE_SERVICE_ACCOUNT_JSON configurado
      if (!sentBranded) {
        auth.languageCode = 'pt-BR';
        await sendPasswordResetEmail(auth, cleanEmail, {
          url: `${window.location.origin}/?resetDone=1&email=${encodeURIComponent(cleanEmail)}`,
          handleCodeInApp: false,
        });
      }

      setLoginData(prev => ({ ...prev, email: cleanEmail, password: '' }));
      setAuthFeedback({
        type: 'success',
        title: 'E-mail de recuperação enviado!',
        text: sentBranded
          ? `Enviamos um e-mail personalizado do GESTE para ${cleanEmail}. Clique no botão "Redefinir Minha Senha Agora" (confira também a pasta Spam), escolha sua nova senha e o sistema entrará automaticamente!`
          : `Enviamos o link de redefinição para ${cleanEmail}. Abra sua Caixa de Entrada (ou Spam), clique no link, salve sua nova senha e volte aqui para entrar com ela.`
      });
    } catch (error) {
      console.error('Erro reset senha:', error);
      let msg = `Não foi possível enviar o e-mail de recuperação (${error.code || 'erro desconhecido'}). Tente novamente em instantes.`;
      if (error.code === 'auth/invalid-email') {
        msg = 'O endereço de e-mail digitado parece inválido. Confira se não há espaços ou erros de digitação.';
      } else if (error.code === 'auth/user-not-found') {
        msg = 'Não encontramos nenhuma conta cadastrada com este e-mail.';
      } else if (error.code === 'auth/too-many-requests') {
        msg = 'Muitas solicitações seguidas. Aguarde alguns minutos antes de pedir outro e-mail.';
      } else if (error.code === 'auth/network-request-failed') {
        msg = 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
      }
      setAuthFeedback({ type: 'error', title: 'Erro na recuperação', text: msg });
    } finally {
      setIsSendingReset(false);
    }
  };

  const generateAdminOtp = () => {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  };

  const sendAdminOtpEmail = async (targetEmail, userName, code) => {
    const formattedCode = `${code.slice(0, 3)} ${code.slice(3)}`;
    const otpHtml = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #1F2937; max-width: 560px; margin: 0 auto; background: #ffffff; padding: 32px; border-radius: 14px; border-top: 5px solid #FF921C; box-shadow: 0 8px 24px rgba(0,0,0,0.08);">
        <div style="text-align: center; margin-bottom: 24px;">
          <img src="https://adm.geste.app.br/favicon.jpg" alt="GESTE" style="width: 68px; height: 68px; border-radius: 14px; margin-bottom: 10px;" />
          <h1 style="color: #FF921C; margin: 0; font-size: 24px; font-weight: 800;">GESTE Gestão</h1>
          <p style="color: #64748B; font-size: 13px; margin: 4px 0 0;">Confirmação de E-mail Empresarial</p>
        </div>
        <p style="font-size: 15px; color: #374151;">Olá, <strong>${userName || 'Usuário'}</strong>,</p>
        <p style="font-size: 15px; line-height: 1.6; color: #4B5563;">Para confirmar que este e-mail realmente existe e pertence a você antes de criar sua conta no painel <strong>GESTE Gestão</strong>, digite o código abaixo:</p>
        <div style="background: #FFF7ED; border: 2px dashed #FF921C; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
          <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 1.5px; color: #9A3412; font-weight: 700; margin-bottom: 6px;">Seu código de verificação</div>
          <div style="font-size: 36px; font-weight: 800; letter-spacing: 6px; color: #111827;">${formattedCode}</div>
          <div style="font-size: 12px; color: #64748B; margin-top: 8px;">Válido por 10 minutos • Não compartilhe este código</div>
        </div>
        <p style="font-size: 13px; color: #6B7280; text-align: center;">Se você não solicitou este cadastro, basta ignorar este e-mail — nenhuma conta será criada.</p>
      </div>
    `;
    await sendAdminEmailPreferServer({
      to: targetEmail,
      subject: `${code} é o seu código de verificação — GESTE Gestão`,
      html: otpHtml,
      fromName: 'GESTE Gestão',
    });
  };

  const handleResendAdminOtp = async () => {
    if (!adminOtpChallenge || adminOtpCooldown > 0) return;
    setIsLoggingIn(true);
    setAuthFeedback(null);
    try {
      const newCode = generateAdminOtp();
      await sendAdminOtpEmail(adminOtpChallenge.email, adminOtpChallenge.pendingData.name, newCode);
      setAdminOtpChallenge(prev => ({ ...prev, code: newCode, expiresAt: Date.now() + 10 * 60 * 1000, attempts: 0 }));
      setAdminOtpCooldown(60);
      setAdminOtpInput('');
      setAuthFeedback({
        type: 'success',
        title: 'Novo código enviado!',
        text: `Enviamos um novo código de 6 dígitos para ${adminOtpChallenge.email}. Verifique Caixa de Entrada e Spam.`
      });
    } catch (err) {
      console.error(err);
      setAuthFeedback({ type: 'error', title: 'Erro ao reenviar', text: 'Não foi possível reenviar o código agora.' });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleConfirmAdminOtp = async (e) => {
    e.preventDefault();
    if (!adminOtpChallenge) return;
    setAuthFeedback(null);

    const typed = adminOtpInput.replace(/\D/g, '');
    if (typed.length !== 6) {
      setAuthFeedback({ type: 'error', title: 'Código incompleto', text: 'Digite os 6 dígitos enviados para o seu e-mail.' });
      return;
    }
    if (Date.now() > adminOtpChallenge.expiresAt) {
      setAuthFeedback({ type: 'error', title: 'Código expirado', text: 'Este código venceu após 10 minutos. Clique em "Reenviar código".' });
      return;
    }
    if (adminOtpChallenge.attempts >= 5) {
      setAuthFeedback({ type: 'error', title: 'Limite de tentativas excedido', text: 'Clique em "Reenviar código" para gerar um novo código.' });
      return;
    }
    if (typed !== adminOtpChallenge.code) {
      const nextAttempts = adminOtpChallenge.attempts + 1;
      setAdminOtpChallenge(prev => ({ ...prev, attempts: nextAttempts }));
      setAuthFeedback({
        type: 'error',
        title: 'Código incorreto',
        text: `O código digitado não confere. Tentativas restantes: ${Math.max(0, 5 - nextAttempts)}.`
      });
      return;
    }

    const p = adminOtpChallenge.pendingData;
    setIsLoggingIn(true);
    try {
      await createUserWithEmailAndPassword(auth, p.email, p.password);

      const userRefCheck = doc(db, 'users', p.email);
      let userSnapCheck;
      try {
        userSnapCheck = await getDoc(userRefCheck);
      } catch (dbErr) {
        console.error(dbErr);
      }

      if (userSnapCheck && userSnapCheck.exists()) {
        setAuthFeedback({ type: 'error', title: 'Conta já existente', text: 'Este e-mail já está vinculado a outro cadastro.' });
        setIsLoggingIn(false);
        return;
      }

      const nowIso = new Date().toISOString();
      const trialEndsIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const existingComp = companies.find(c =>
        (c.cnpj || '').replace(/\D/g, '') === (p.companyCnpj || '').replace(/\D/g, '')
      );
      const assignedPlan = p.isNewCompany
        ? normalizePlanId(p.selectedPlan || 'basico')
        : normalizePlanId(existingComp?.plan || 'completo');
      const assignedStatus = p.isNewCompany
        ? 'trial'
        : (existingComp?.planStatus || 'active');
      const assignedTrialEnds = p.isNewCompany
        ? trialEndsIso
        : (existingComp?.trialEndsAt || null);

      const userDoc = {
        name: p.name,
        email: p.email,
        company: p.company,
        companyEmail: p.companyEmail,
        companyCnpj: p.companyCnpj,
        role: p.isNewCompany ? 'Administrador' : 'Vendedor',
        approved: true,
        plan: 'completo',
        planStatus: 'active',
        trialStartedAt: p.isNewCompany ? nowIso : (existingComp?.trialStartedAt || null),
        trialEndsAt: assignedTrialEnds,
        planBillingMode: 'monthly',
        emailVerifiedByOtp: true,
        emailVerifiedAt: nowIso,
        passwordHint: makePasswordHint(p.password),
        phone: p.phone || '',
        createdAt: nowIso,
        lastLoginAt: nowIso
      };
      await setDoc(doc(db, 'users', p.email), userDoc);

      if (p.companyCnpj && p.company) {
        const compRef = doc(db, 'companies', p.companyCnpj.replace(/\D/g, ''));
        const compPayload = {
          name: p.company,
          cnpj: p.companyCnpj,
          createdAt: nowIso
        };
        if (p.isNewCompany) {
          compPayload.slug = slugifyStoreName(p.companySlug || p.company) || p.companyCnpj.replace(/\D/g, '');
          compPayload.plan = assignedPlan;
          compPayload.planStatus = 'trial';
          compPayload.trialStartedAt = nowIso;
          compPayload.trialEndsAt = trialEndsIso;
          compPayload.planBillingMode = 'monthly';
          compPayload.planUpdatedAt = nowIso;
        }
        await setDoc(compRef, compPayload, { merge: true });
      }

      // Se a nova empresa já informou as chaves do Mercado Pago no cadastro, valida e grava no cofre privado do servidor
      if (p.isNewCompany && p.companyMpPublicKey && p.companyMpAccessToken && auth.currentUser) {
        try {
          const idToken = await auth.currentUser.getIdToken(true);
          const payResp = await fetch('https://geste.app.br/api/admin/save-store-payment-config', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${idToken}`
            },
            body: JSON.stringify({
              companyCnpj: p.companyCnpj,
              mpPublicKey: p.companyMpPublicKey,
              mpAccessToken: p.companyMpAccessToken
            })
          });
          const payData = await payResp.json().catch(() => ({}));
          if (!payResp.ok || !payData.ok) {
            setStorePayFeedback({
              type: 'error',
              text: `Sua empresa foi criada, mas as chaves do Mercado Pago precisam ser revisadas: ${payData.error || 'verifique em Sistema > Recebimentos.'}`
            });
          } else {
            setStorePayFeedback({
              type: 'success',
              text: `Conta Mercado Pago (${payData.mpAccountHolder}) conectada automaticamente na criação da empresa!`
            });
          }
        } catch (payErr) {
          console.warn('Aviso ao conectar Mercado Pago no cadastro:', payErr);
        }
      }

      setAdminOtpChallenge(null);
      setAdminOtpInput('');
      setActiveTab('estoque');
      setCurrentUser({ ...userDoc });
    } catch (err) {
      console.error('Erro cadastro pós-OTP Gestão:', err);
      if (err.code === 'auth/email-already-in-use') {
        setAuthFeedback({ type: 'error', title: 'E-mail já cadastrado', text: 'Este e-mail já está em uso. Volte para "Entrar" ou use "Esqueci minha senha".' });
      } else if (err.code === 'auth/weak-password') {
        setAuthFeedback({ type: 'error', title: 'Senha muito curta', text: 'A senha precisa ter no mínimo 6 caracteres.' });
      } else {
        setAuthFeedback({ type: 'error', title: 'Erro ao criar conta', text: err.message });
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthFeedback(null);
    const rawTrimmedEmail = (loginData.email || '').trim();
    const cleanEmail = rawTrimmedEmail.toLowerCase();
    const cleanPassword = loginData.password || '';

    if (loginMode === 'login') {
      if (!cleanEmail || !cleanPassword) {
        setAuthFeedback({
          type: 'error',
          title: 'Campos obrigatórios',
          text: 'Por favor, preencha seu E-mail e Senha para entrar.'
        });
        return;
      }
      setIsLoggingIn(true);
      try {
        // Garante que nenhuma sessão antiga interfira no novo login
        try { await signOut(auth); } catch {}

        // 1) Autentica primeiro no Firebase Auth (erro aqui realmente indica e-mail/senha inválidos)
        let cred = null;
        try {
          cred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        } catch (authError) {
          console.error('Erro Firebase Auth login:', authError?.code, authError);
          let msg = `Não foi possível entrar (${authError?.code || 'erro de autenticação'}). Confira seus dados e tente novamente.`;
          if (
            authError.code === 'auth/invalid-credential' ||
            authError.code === 'auth/invalid-login-credentials' ||
            authError.code === 'auth/wrong-password' ||
            authError.code === 'auth/user-not-found'
          ) {
            msg = 'E-mail ou senha incorretos. Se você acabou de trocar a senha pelo link do e-mail, confira se salvou a nova senha e digite sem espaços extras.';
          } else if (authError.code === 'auth/invalid-email') {
            msg = 'O e-mail digitado não é válido. Verifique se há espaços extras.';
          } else if (authError.code === 'auth/too-many-requests') {
            msg = 'Muitas tentativas incorretas seguidas. Aguarde alguns minutos ou toque em "Esqueci minha senha".';
          } else if (authError.code === 'auth/network-request-failed') {
            msg = 'Sem conexão com a internet. Verifique seu sinal e tente novamente.';
          }
          setAuthFeedback({ type: 'error', title: 'Não foi possível entrar', text: msg });
          setIsLoggingIn(false);
          return;
        }

        // 2) Senha 100% validada! Agora busca perfil da empresa no Firestore sem nunca confundir com erro de senha
        const resolved = await resolveStaffProfileByEmail(cleanEmail, rawTrimmedEmail, cred.user.uid);

        if (resolved && !resolved.__isStoreCustomerOnly) {
          // Atualiza dica mascarada (2 primeiros caracteres + ******) e data do último acesso
          try {
            await setDoc(doc(db, 'users', cleanEmail), {
              passwordHint: makePasswordHint(cleanPassword),
              lastLoginAt: new Date().toISOString(),
            }, { merge: true });
          } catch {}
          setCurrentUser({ ...resolved, email: cleanEmail, companyCnpj: resolved.companyCnpj || '00.000.000/0001-00' });
        } else if (resolved?.__isStoreCustomerOnly) {
          setAuthFeedback({
            type: 'error',
            title: 'Conta cadastrada na GESTE Loja (Cliente)',
            text: `Sua senha está correta! Porém, o e-mail "${cleanEmail}" está cadastrado como cliente da loja online (geste.app.br), não como equipe no GESTE Gestão. Para usar o painel de gestão, crie um perfil na aba "Cadastrar".`
          });
        } else {
          setAuthFeedback({
            type: 'error',
            title: 'Perfil de empresa não encontrado',
            text: `Sua senha foi validada com sucesso para "${cleanEmail}", mas não existe um perfil de empresa/vendedor vinculado a este e-mail no GESTE Gestão. Se você for cliente da loja, acesse https://geste.app.br/.`
          });
        }
      } catch (error) {
        console.error('Erro inesperado pós-login:', error);
        setAuthFeedback({
          type: 'error',
          title: 'Erro ao carregar sua conta',
          text: `Sua autenticação funcionou, mas ocorreu um erro ao ler seu perfil (${error?.code || error?.message || 'erro desconhecido'}). Tente novamente.`
        });
      } finally {
        setIsLoggingIn(false);
      }
    } else {
      if (loginData.companySelect !== 'NEW' && !loginData.phone) {
        setAuthFeedback({ type: 'error', title: 'Telefone obrigatório', text: 'O telefone/WhatsApp é obrigatório para vendedores.' });
        return;
      }
      
      if (loginData.name && loginData.company && loginData.companyCnpj && cleanEmail) {
        if (!cleanPassword || cleanPassword.length < 6) {
          setAuthFeedback({ type: 'error', title: 'Senha muito curta', text: 'Crie uma senha com no mínimo 6 caracteres.' });
          return;
        }
        setIsLoggingIn(true);
        try {
          // 1) Validação real de domínio/MX do e-mail antes de enviar o código (timeout curto de 4.5s para nunca travar)
          try {
            const mxController = new AbortController();
            const mxTimer = setTimeout(() => mxController.abort(), 4500);
            const domRes = await fetch('https://geste.app.br/api/auth/check-email-domain', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: cleanEmail }),
              signal: mxController.signal,
            });
            clearTimeout(mxTimer);
            const domData = await domRes.json();
            if (!domRes.ok || domData.valid === false) {
              setAuthFeedback({
                type: 'error',
                title: 'E-mail inválido ou inexistente',
                text: domData.error || 'O domínio deste e-mail não foi encontrado. Verifique se digitou corretamente.'
              });
              setIsLoggingIn(false);
              return;
            }
          } catch (mxErr) {
            console.warn('MX check fallback (Gestão):', mxErr);
          }

          // 2) Envia código OTP de 6 dígitos ANTES de criar conta no Firebase Auth/Firestore
          const code = generateAdminOtp();
          await sendAdminOtpEmail(cleanEmail, loginData.name.trim(), code);
          setAdminOtpChallenge({
            email: cleanEmail,
            code,
            expiresAt: Date.now() + 10 * 60 * 1000,
            attempts: 0,
            pendingData: {
              name: loginData.name.trim(),
              email: cleanEmail,
              password: cleanPassword,
              company: loginData.company.trim(),
              companyEmail: (loginData.companyEmail || cleanEmail).trim().toLowerCase(),
              companyCnpj: loginData.companyCnpj.trim(),
              companySlug: slugifyStoreName(loginData.companySlug || loginData.company),
              role: loginData.companySelect === 'NEW' ? 'Administrador' : 'Vendedor',
              isNewCompany: loginData.companySelect === 'NEW',
              selectedPlan: normalizePlanId(loginData.selectedPlan || 'basico'),
              planBillingMode: 'monthly',
              phone: loginData.companySelect === 'NEW' ? '' : (loginData.phone || ''),
              companyMpPublicKey: (loginData.companyMpPublicKey || '').trim(),
              companyMpAccessToken: (loginData.companyMpAccessToken || '').trim(),
            }
          });
          setAdminOtpInput('');
          setAdminOtpCooldown(60);
          setAuthFeedback({
            type: 'success',
            title: 'Código de 6 dígitos enviado!',
            text: `Enviamos um código de verificação para ${cleanEmail}. Digite o código abaixo para confirmar que o e-mail é seu e concluir o cadastro (verifique também a pasta Spam).`
          });
        } catch (err) {
          console.error('Erro ao enviar OTP Gestão:', err);
          setAuthFeedback({
            type: 'error',
            title: 'Não foi possível enviar o código',
            text: 'Verifique se o e-mail está correto e sua conexão com a internet.'
          });
        } finally {
          setIsLoggingIn(false);
        }
      } else {
        setAuthFeedback({ type: 'error', title: 'Campos obrigatórios', text: 'Por favor, preencha TODOS os campos, incluindo Nome Completo, Empresa e CNPJ.' });
      }
    }
  };

  const handleAddProductToOrder = () => {
    if (!orderProduct.sku || !orderProduct.name || orderProduct.quantity <= 0) return;
    const updatedProducts = [...newOrder.products, { ...orderProduct }];
    const total = updatedProducts.reduce((acc, curr) => acc + (Number(curr.quantity) * Number(curr.price)), 0);
    setNewOrder({ ...newOrder, products: updatedProducts, totalValue: total });
    setOrderProduct({ sku: '', name: '', quantity: 1, price: 0, location: '' });
  };
  
  const handleRemoveProductFromOrder = (index) => {
    const updatedProducts = newOrder.products.filter((_, i) => i !== index);
    const total = updatedProducts.reduce((acc, curr) => acc + (Number(curr.quantity) * Number(curr.price)), 0);
    setNewOrder({ ...newOrder, products: updatedProducts, totalValue: total });
  };

  const handleAddOrder = async (e) => {
    e.preventDefault();
    if (newOrder.products.length === 0) {
      alert('Adicione pelo menos um produto ao pedido!');
      return;
    }
    const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';
    const order = {
      ...newOrder,
      id: Date.now().toString(),
      status: 'Requisição',
      date: new Date().toISOString(),
      companyCnpj: activeCnpj
    };
    try {
      await setDoc(doc(db, 'orders', order.id), order);
      setIsOrderModalOpen(false);
      setNewOrder({ supplier: '', cnpj: '', products: [], document: '', issueDate: '', totalValue: 0 });
    } catch (err) {
      console.error('Erro ao salvar pedido:', err);
    }
  };

  const advanceOrderStatus = async (orderId, currentStatus) => {
    const statusFlow = ['Requisição', 'Pedido de Compra', 'Aprovação', 'Faturado pelo Fornecedor', 'Recebido'];
    const currentIndex = statusFlow.indexOf(currentStatus);
    if (currentIndex < statusFlow.length - 1) {
      const nextStatus = statusFlow[currentIndex + 1];
      
      try {
        if (nextStatus === 'Recebido') {
          const order = orders.find(o => o.id === orderId);
          const date = new Date().toISOString();
          const activeCnpj = currentUser?.companyCnpj || currentUser?.cnpj || '00.000.000/0001-00';

          for (const prod of order.products) {
            const existingItem = items.find(i => i.sku === prod.sku);
            if (existingItem) {
              await setDoc(doc(db, 'items', existingItem.id), { ...existingItem, quantity: existingItem.quantity + Number(prod.quantity), lastMovementDate: date });
            } else {
              const newItemId = Date.now().toString() + Math.random().toString();
              await setDoc(doc(db, 'items', newItemId), {
                id: newItemId,
                sku: prod.sku,
                name: prod.name,
                quantity: Number(prod.quantity),
                price: Number(prod.price),
                location: prod.location || 'Não definida',
                lastMovementDate: date,
                companyCnpj: activeCnpj
              });
            }
            
            const movId = Date.now().toString() + Math.random().toString();
            await setDoc(doc(db, 'movements', movId), {
              id: movId,
              sku: prod.sku,
              type: 'ENTRADA',
              quantity: Number(prod.quantity),
              date: date,
              user: currentUser.name,
              reason: `Pedido de Compra: ${order.supplier}`,
              companyCnpj: activeCnpj
            });
          }
        }
        
        const orderToUpdate = orders.find(o => o.id === orderId);
        if (orderToUpdate) {
          await setDoc(doc(db, 'orders', orderId), { ...orderToUpdate, status: nextStatus });
        }
      } catch (err) {
        console.error('Erro ao avançar status do pedido:', err);
      }
    }
  };

  // CRM Logic
  const handleAddProductToDeal = () => {
    if (!dealProduct.sku || !dealProduct.name || dealProduct.quantity <= 0) return;
    const updatedProducts = [...newDeal.products, { ...dealProduct }];
    const total = updatedProducts.reduce((acc, curr) => acc + (Number(curr.quantity) * Number(curr.price)), 0);
    setNewDeal({ ...newDeal, products: updatedProducts, value: total });
    setDealProduct({ sku: '', name: '', quantity: 1, price: 0 });
  };

  const handleRemoveProductFromDeal = (index) => {
    const updatedProducts = newDeal.products.filter((_, i) => i !== index);
    const total = updatedProducts.reduce((acc, curr) => acc + (Number(curr.quantity) * Number(curr.price)), 0);
    setNewDeal({ ...newDeal, products: updatedProducts, value: total });
  };

  const handleAddDeal = async (e) => {
    e.preventDefault();
    const deal = {
      ...newDeal,
      id: Date.now().toString(),
      status: 'Prospecção',
      date: new Date().toISOString(),
      salesperson: currentUser.name,
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00',
      tracking: [{ msg: 'Oportunidade criada', date: new Date().toISOString() }]
    };
    await setDoc(doc(db, 'deals', deal.id), deal);
    setIsDealModalOpen(false);
    setNewDeal({ client: '', title: '', value: 0, products: [] });
  };

  const handleAddTrackingMessage = async (e) => {
    e.preventDefault();
    if (!trackingModal) return;

    try {
      const dealRef = doc(db, 'deals', trackingModal.dealId);
      const deal = deals.find(d => d.id === trackingModal.dealId);
      const currentTracking = deal?.tracking || [];
      const updates = {
        tracking: [...currentTracking, {
          msg: trackingModal.msg || trackingModal.status,
          date: new Date().toISOString()
        }]
      };
      
      if (trackingModal.status) {
        updates.shippingStatus = trackingModal.status;
      }

      await updateDoc(dealRef, updates);
      setTrackingModal(null);
      alert('Rastreio atualizado com sucesso!');
    } catch (err) {
      console.error(err);
      alert('Erro ao atualizar rastreio.');
    }
  };

  const handleSendInternalMessage = async (e) => {
    e.preventDefault();
    if (!internalChat || !internalChat.msg.trim()) return;

    try {
      const dealRef = doc(db, 'deals', internalChat.dealId);
      const deal = deals.find(d => d.id === internalChat.dealId);
      const currentMessages = deal?.messages || [];
      const nowIso = new Date().toISOString();
      await updateDoc(dealRef, {
        clientRead: false,
        chatViewedByAdmin: true,
        lastAdminMessageAt: nowIso,
        messages: [...currentMessages, {
          sender: currentUser.name,
          role: 'admin',
          text: internalChat.msg.trim(),
          date: nowIso
        }]
      });
      setInternalChat(prev => ({ ...prev, msg: '' }));
    } catch (err) {
      console.error(err);
      alert('Erro ao enviar mensagem.');
    }
  };

  const archiveDeal = async (dealId) => {
    if (!window.confirm('Deseja arquivar este pedido? Ele será removido do painel principal, mas poderá ser exportado no histórico.')) return;
    try {
      await updateDoc(doc(db, 'deals', dealId), { archived: true });
    } catch (err) {
      console.error(err);
      alert('Erro ao arquivar pedido.');
    }
  };

  const exportToExcel = () => {
    if (!isManager) return alert('Permissão negada: apenas Administradores e Subadministradores podem exportar a base completa de clientes e vendas.');
    const data = deals.filter(d => d.archived);
    if (data.length === 0) {
      alert("Nenhum negócio (Ganho ou Perdido) disponível para exportação..");
      return;
    }
    const headers = ["Data", "Protocolo", "Cliente", "Telefone", "Vendedor", "Status", "Valor (R$)", "Produtos"];
    const csvRows = [headers.join(',')];
    data.forEach(d => {
      const prods = d.products ? d.products.map(p => `${p.quantity}x ${p.name}`).join(' | ') : '';
      const row = [
        new Date(d.date).toLocaleDateString('pt-BR'),
        `"${d.id.slice(-6)}"`,
        `"${d.client}"`,
        `"${d.phone || ''}"`,
        `"${d.salesperson || ''}"`,
        `"${d.status}"`,
        d.value.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
        `"${prods}"`
      ];
      csvRows.push(row.join(','));
    });
    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + csvRows.join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "historico_crm_arquivados.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const advanceDealStatus = async (dealId, currentStatus) => {
    const statusFlow = ['Prospecção', 'Qualificação', 'Proposta', 'Negociação', 'Ganho', 'Perdido'];
    const currentIndex = statusFlow.indexOf(currentStatus);
    if (currentIndex < statusFlow.length - 1 && currentStatus !== 'Ganho' && currentStatus !== 'Perdido') {
      const nextStatus = statusFlow[currentIndex + 1];
      
      if (nextStatus === 'Ganho') {
        const deal = deals.find(d => d.id === dealId);
        let updatedItems = [...items];
        let newMovements = [...movements];
        const date = new Date().toISOString();

        for (const prod of deal.products) {
          const existingItemIndex = updatedItems.findIndex(i => i.sku === prod.sku);
          if (existingItemIndex >= 0) {
            const updItem = updatedItems[existingItemIndex];
            updItem.quantity -= Number(prod.quantity);
            updItem.lastMovementDate = date;
            await setDoc(doc(db, 'items', updItem.id), updItem);
          } else {
             const newItemObj = {
              id: Date.now().toString() + Math.random().toString(),
              sku: prod.sku,
              name: prod.name,
              quantity: -Number(prod.quantity),
              price: Number(prod.price),
              location: 'Não definida',
              lastMovementDate: date
            };
            await setDoc(doc(db, 'items', newItemObj.id), newItemObj);
            updatedItems.push(newItemObj);
          }
          
          const mov = {
            id: Date.now().toString() + Math.random().toString(),
            sku: prod.sku,
            type: 'SAIDA',
            quantity: Number(prod.quantity),
            date: date,
            user: currentUser.name,
            client: deal.client,
            reason: `Venda Fechada (Cliente: ${deal.client})`,
            companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00'
          };
          await setDoc(doc(db, 'movements', mov.id), mov);
        }
        
        deal.status = nextStatus;
        await setDoc(doc(db, 'deals', dealId), deal);
        
        // Update customer purchases count if linked
        if (deal.customerCpf) {
          const customer = customers.find(c => c.cpf === deal.customerCpf);
          if (customer) {
            const updatedCustomer = { ...customer, purchases: (customer.purchases || customer.totalPurchases || 0) + 1 };
            await setDoc(doc(db, 'customers', customer.id), updatedCustomer);
          }
        }
      } else {
        const deal = deals.find(d => d.id === dealId);
        deal.status = nextStatus;
        await setDoc(doc(db, 'deals', dealId), deal);
      }
    }
  };

  const markDealLost = async (dealId) => {
    if(window.confirm('Marcar como Perdido?')) {
      const deal = deals.find(d => d.id === dealId);
      deal.status = 'Perdido';
      await setDoc(doc(db, 'deals', dealId), deal);
    }
  };

  const handleOpenNfeModal = (deal) => {
    setSelectedNfeDeal(deal);
    
    // Auto-fill from customer profile if available
    let destinatario = { cnpjDestinatario: '', cepDestinatario: '', enderecoDestinatario: '', cidadeDestinatario: '' };
    if (deal.customerCpf) {
      const customer = customers.find(c => c.cpf === deal.customerCpf);
      if (customer) {
        destinatario.cnpjDestinatario = customer.cpf;
        destinatario.cepDestinatario = customer.zip || '';
        destinatario.enderecoDestinatario = [customer.address, customer.neighborhood].filter(Boolean).join(', ');
        destinatario.cidadeDestinatario = [customer.city, customer.state].filter(Boolean).join(' / ');
      }
    }
    
    setNfeFormData(prev => ({
      ...prev,
      ...destinatario
    }));
    
    setIsNfeModalOpen(true);
  };

  const handleEmitNfe = async (e) => {
    e.preventDefault();
    setIsEmitindoNfe(true);
    
    // Simulate file upload
    setTimeout(async () => {
      try {
        await updateDoc(doc(db, 'deals', selectedNfeDeal.id), { nfeEmitted: true, nfeFile: 'upload_mock.pdf' });
        setSelectedNfeDeal({...selectedNfeDeal, nfeEmitted: true, nfeFile: 'upload_mock.pdf'});
        setIsEmitindoNfe(false);
      } catch (err) {
        console.error(err);
        setIsEmitindoNfe(false);
      }
    }, 1500);
  };

  const handleViewPdf = (deal) => {
    const printWindow = window.open('', '_blank');
    const invoiceHtml = generateDanfeHtml(deal, currentUser, deal.nfeData || {});
    printWindow.document.write(invoiceHtml);
    printWindow.document.close();
  };

  const confirmAddToCart = () => {
    if (!purchaseItem) return;
    
    const existing = cart.find(c => c.sku === purchaseItem.sku);
    if (existing) {
      setCart(cart.map(c => c.sku === purchaseItem.sku ? { ...c, cartQuantity: c.cartQuantity + purchaseQuantity } : c));
    } else {
      setCart([...cart, { ...purchaseItem, cartQuantity: purchaseQuantity }]);
    }
    
    setPurchaseItem(null);
    setIsCartOpen(true);
  };

  const handleCheckout = () => {
    if (cart.length === 0) return;

    const newDealId = Date.now().toString();
    const dealTotal = cart.reduce((a,c) => a + (c.price * c.cartQuantity), 0);
    const deal = {
      id: newDealId,
      client: 'Cliente Web (' + checkoutMethod + ')',
      title: 'Venda via Carrinho',
      value: dealTotal,
      status: 'Ganho',
      products: cart.map(c => ({ sku: c.sku, name: c.name, quantity: c.cartQuantity, price: c.price })),
      salesperson: currentUser.name,
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00'
    };
    
    setDeals([deal, ...deals]);
    
    let updatedItems = [...items];
    let newMovements = [...movements];
    const date = new Date().toISOString();
    
    cart.forEach(c => {
      const idx = updatedItems.findIndex(i => i.sku === c.sku);
      if (idx >= 0) {
        updatedItems[idx].quantity -= c.cartQuantity;
        updatedItems[idx].lastMovementDate = date;
      }
      newMovements.unshift({
        id: Date.now().toString() + Math.random().toString(),
        sku: c.sku,
        type: 'SAIDA',
        quantity: c.cartQuantity,
        date: date,
        user: currentUser.name,
        reason: `Venda (ID: ${deal.id})`,
        companyCnpj: currentUser.companyCnpj || currentUser.cnpj || '00.000.000/0001-00'
      });
    });
    
    setItems(updatedItems);
    setMovements(newMovements);

    alert(`Compra finalizada com sucesso via ${checkoutMethod}!\nVenda registrada automaticamente no CRM e baixa do estoque efetuada.`);
    setCart([]);
    setIsCartOpen(false);
  };

  if (passwordResetChallenge) {
    return (
      <ResetPasswordPage
        appName="GESTE Gestão"
        status={passwordResetChallenge.status}
        email={passwordResetChallenge.email}
        errorMsg={passwordResetChallenge.errorMsg}
        successMsg={passwordResetChallenge.successMsg}
        submitting={isConfirmingReset}
        onSubmit={handleConfirmBrandedPasswordReset}
        onGoToLogin={() => {
          setPasswordResetChallenge(null);
          setLoginMode('login');
          try { window.history.replaceState({}, '', '/'); } catch {}
        }}
      />
    );
  }

  if (!currentUser) {
    const insideApp = isRunningInAndroidApp();
    return (
      <div className={`login-page-shell ${insideApp ? 'is-android-app' : ''}`}>
        <div className="responsive-admin-login-wrapper">
          <div className="responsive-admin-login-form-container">
            <div className="responsive-admin-login-inner">
              <div className="responsive-admin-login-brand">
                <img src={logo} alt="Logo GESTE" className="login-brand-logo" />
                <h2>Bem-vindo à {companies[0]?.name || 'Resende Auto Peças'}</h2>
                <p>Faça login para acessar o painel de gestão e estoque.</p>
              </div>

              <div className="responsive-admin-login-form">
                <div className="login-mode-switch">
                  <button 
                    type="button" 
                    className={loginMode === 'login' ? 'btn-primary login-mode-btn' : 'btn-secondary login-mode-btn'} 
                    onClick={() => { setLoginMode('login'); setAuthFeedback(null); }}
                  >
                    Entrar
                  </button>
                  <button 
                    type="button" 
                    className={loginMode === 'register' ? 'btn-primary login-mode-btn' : 'btn-secondary login-mode-btn'} 
                    onClick={() => { setLoginMode('register'); setAuthFeedback(null); }}
                  >
                    Cadastrar
                  </button>
                </div>

                {authFeedback && (
                  <div className={`auth-feedback-box ${authFeedback.type === 'success' ? 'success' : 'error'}`}>
                    <div className="auth-feedback-title">{authFeedback.title}</div>
                    <div className="auth-feedback-text">{authFeedback.text}</div>
                  </div>
                )}

                {adminOtpChallenge ? (
                  <form onSubmit={handleConfirmAdminOtp}>
                    <div style={{ background: '#fff7ed', border: '1px solid rgba(255, 146, 28, 0.35)', borderRadius: '14px', padding: '1rem', marginBottom: '1.25rem', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.82rem', color: '#9a3412', fontWeight: 700, marginBottom: '0.25rem' }}>Verificação obrigatória de e-mail</div>
                      <div style={{ fontSize: '0.84rem', color: '#475569' }}>
                        Digite o código de <strong>6 dígitos</strong> enviado para:<br />
                        <strong style={{ color: '#111827' }}>{adminOtpChallenge.email}</strong>
                      </div>
                    </div>

                    <div className="form-group login-field">
                      <label style={{ textAlign: 'center', display: 'block' }}>Código de 6 dígitos</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        autoFocus
                        placeholder="000000"
                        value={adminOtpInput}
                        onChange={e => setAdminOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        style={{ textAlign: 'center', fontSize: '1.75rem', fontWeight: 800, letterSpacing: '0.45em', padding: '0.9rem' }}
                      />
                    </div>

                    <button type="submit" disabled={isLoggingIn || adminOtpInput.length !== 6} className="btn-primary login-submit-btn">
                      {isLoggingIn ? 'Confirmando...' : 'Confirmar Código e Criar Conta'}
                    </button>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', gap: '0.5rem' }}>
                      <button
                        type="button"
                        disabled={adminOtpCooldown > 0 || isLoggingIn}
                        onClick={handleResendAdminOtp}
                        style={{ background: 'none', border: 'none', color: adminOtpCooldown > 0 ? '#94a3b8' : 'var(--primary-color)', fontWeight: 600, fontSize: '0.84rem', cursor: adminOtpCooldown > 0 ? 'default' : 'pointer', padding: 0 }}
                      >
                        {adminOtpCooldown > 0 ? `Reenviar em ${adminOtpCooldown}s` : 'Reenviar código'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAdminOtpChallenge(null); setAdminOtpInput(''); setAuthFeedback(null); }}
                        style={{ background: 'none', border: 'none', color: '#64748b', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                      >
                        Alterar e-mail
                      </button>
                    </div>
                  </form>
                ) : (
                <form onSubmit={handleLogin}>
                  {loginMode === 'login' && (
                    <>
                      <div className="form-group login-field">
                        <label>E-mail</label>
                        <input 
                          type="email" 
                          required 
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="email"
                          placeholder="Seu e-mail cadastrado"
                          value={loginData.email}
                          onChange={e => setLoginData({...loginData, email: e.target.value})}
                        />
                      </div>
                      <div className="form-group login-field">
                        <label>Senha</label>
                        <div style={{ position: 'relative', width: '100%' }}>
                          <input 
                            type={showPassword ? "text" : "password"} 
                            required 
                            autoComplete="current-password"
                            placeholder="Sua senha"
                            value={loginData.password || ''}
                            onChange={e => setLoginData({...loginData, password: e.target.value})}
                            style={{ width: '100%', paddingRight: '46px', boxSizing: 'border-box' }}
                          />
                          <button type="button" onClick={() => setShowPassword(!showPassword)} className="password-eye-btn" aria-label="Mostrar ou ocultar senha">
                            {showPassword ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', color: '#6b7280' }}><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', color: '#6b7280' }}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                  {loginMode === 'register' && (
                    <>
                      <div className="form-group login-field">
                        <label>Nome Completo</label>
                        <input 
                          type="text" 
                          required 
                          placeholder="Ex: João Silva"
                          value={loginData.name}
                          onChange={e => setLoginData({...loginData, name: e.target.value})}
                        />
                      </div>
                      <div className="form-group login-field">
                        <label>E-mail</label>
                        <input 
                          type="email" 
                          required 
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="email"
                          placeholder="Seu melhor e-mail"
                          value={loginData.email}
                          onChange={e => setLoginData({...loginData, email: e.target.value})}
                        />
                      </div>
                      <div className="form-group login-field">
                        <label>Senha</label>
                        <div style={{ position: 'relative', width: '100%' }}>
                          <input 
                            type={showPassword ? "text" : "password"} 
                            required 
                            minLength={6}
                            autoComplete="new-password"
                            placeholder="Crie uma senha (mínimo 6 caracteres)"
                            value={loginData.password || ''}
                            onChange={e => setLoginData({...loginData, password: e.target.value})}
                            style={{ width: '100%', paddingRight: '46px', boxSizing: 'border-box' }}
                          />
                          <button type="button" onClick={() => setShowPassword(!showPassword)} className="password-eye-btn" aria-label="Mostrar ou ocultar senha">
                            {showPassword ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', color: '#6b7280' }}><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', color: '#6b7280' }}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                
                

                {loginMode === 'register' && (
                  <>
                    {resolvedCompanyFromUrl ? (
                      <div style={{ background: '#fff7ed', border: '1px solid rgba(255,146,28,0.4)', borderRadius: '12px', padding: '0.85rem 1rem', marginBottom: '1.25rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#c2410c' }}>
                          Cadastro exclusivo da equipe
                        </div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
                          {resolvedCompanyFromUrl.name}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
                          Sua conta será vinculada automaticamente a esta loja como <strong>Vendedor</strong> (aguardando aprovação do gestor).
                        </div>
                      </div>
                    ) : (
                      <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                        <label>Selecione sua Empresa</label>
                        <select 
                          value={loginData.companySelect || ''} 
                          onChange={e => {
                            const selectedValue = e.target.value;
                            if (selectedValue === 'NEW') {
                              setLoginData({...loginData, companySelect: 'NEW', companyCnpj: '', company: '', companySlug: '', role: 'Administrador'});
                            } else if (selectedValue) {
                              const selectedCompany = companies.find(c => c.cnpj === selectedValue);
                              setLoginData({
                                ...loginData, 
                                companySelect: selectedValue,
                                companyCnpj: selectedCompany?.cnpj || '',
                                company: selectedCompany?.name || '',
                                companyEmail: selectedCompany?.email || loginData.companyEmail || '',
                                role: 'Vendedor',
                              });
                            } else {
                              setLoginData({...loginData, companySelect: '', companyCnpj: '', company: '', role: 'Vendedor'});
                            }
                          }}
                          required
                          style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'white', width: '100%', outline: 'none' }}
                        >
                          <option value="">Selecione uma empresa</option>
                          {companies.map(c => (
                            <option key={c.id || c.cnpj} value={c.cnpj}>{c.name} ({c.cnpj})</option>
                          ))}
                          <option value="NEW">+ Cadastrar Nova Loja / Empresa</option>
                        </select>
                      </div>
                    )}

                    {!resolvedCompanyFromUrl && loginData.companySelect === 'NEW' && (
                      <>
                        <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                          <label>Nome da Empresa / Loja</label>
                          <input 
                            type="text" 
                            required 
                            placeholder="Ex: Minha Loja Ltda"
                            value={loginData.company}
                            onChange={e => {
                              const nextName = e.target.value;
                              setLoginData(prev => ({
                                ...prev,
                                company: nextName,
                                companySlug: prev.companySlugManuallyEdited ? prev.companySlug : slugifyStoreName(nextName),
                              }));
                            }}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                          <label>Endereço Exclusivo / Subdomínio da Loja</label>
                          <input
                            type="text"
                            required
                            placeholder="ex: minha-loja"
                            value={loginData.companySlug || ''}
                            onChange={e => {
                              const typingSlug = String(e.target.value || '')
                                .normalize('NFD')
                                .replace(/[\u0300-\u036f]/g, '')
                                .toLowerCase()
                                .replace(/[^a-z0-9-]+/g, '-')
                                .replace(/--+/g, '-')
                                .replace(/^-+/, '')
                                .slice(0, 36);
                              setLoginData(prev => ({
                                ...prev,
                                companySlug: typingSlug,
                                companySlugManuallyEdited: true,
                              }));
                            }}
                            onBlur={() => setLoginData(prev => ({ ...prev, companySlug: slugifyStoreName(prev.companySlug || prev.company) }))}
                          />
                          {(() => {
                            const previewSlug = slugifyStoreName(loginData.companySlug || loginData.company) || 'sua-loja';
                            return (
                              <div translate="no" className="notranslate" style={{ marginTop: '0.45rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.6rem 0.75rem', fontSize: '0.75rem', color: '#475569', lineHeight: 1.5 }}>
                                <div>Subdomínio da Loja (Instagram/Bio): <strong style={{ color: '#c2410c' }}>{`https://${previewSlug}.geste.app.br`}</strong></div>
                                <div>Link da Equipe (Vendedores): <strong style={{ color: '#0f172a' }}>{`adm.geste.app.br/?empresa=${previewSlug}`}</strong></div>
                              </div>
                            );
                          })()}
                        </div>
                        <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                          <label>CNPJ da Empresa</label>
                          <input 
                            type="text" 
                            required 
                            placeholder="00.000.000/0000-00"
                            value={loginData.companyCnpj}
                            maxLength={18}
                            onChange={e => {
                              let v = e.target.value.replace(/\D/g, '');
                              if (v.length > 14) v = v.slice(0, 14);
                              v = v.replace(/^(\d{2})(\d)/, '$1.$2');
                              v = v.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
                              v = v.replace(/\.(\d{3})(\d)/, '.$1/$2');
                              v = v.replace(/(\d{4})(\d)/, '$1-$2');
                              setLoginData({...loginData, companyCnpj: v});
                            }}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                          <label>E-mail da Empresa</label>
                          <input 
                            type="email" 
                            required 
                            placeholder="contato@empresa.com"
                            value={loginData.companyEmail}
                            onChange={e => setLoginData({...loginData, companyEmail: e.target.value})}
                          />
                        </div>

                        {/* Conta Bancária / Mercado Pago da Nova Loja (Opcional no cadastro — também editável em Sistema) */}
                        <div style={{ marginBottom: '1.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.85rem 1rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                                Conta de Recebimento da Loja (Mercado Pago)
                              </div>
                              <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '0.15rem' }}>
                                Opcional agora — você também pode configurar depois em <strong>Sistema &gt; Recebimentos</strong>.
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowSignupMpFields(prev => !prev)}
                              style={{
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                color: '#0f172a',
                                borderRadius: '8px',
                                padding: '0.35rem 0.7rem',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                flexShrink: 0
                              }}
                            >
                              {showSignupMpFields ? 'Ocultar' : 'Configurar agora'}
                            </button>
                          </div>
                          {showSignupMpFields && (
                            <div style={{ marginTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                              <div style={{ fontSize: '0.73rem', color: '#475569', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', padding: '0.55rem 0.7rem', lineHeight: 1.45 }}>
                                Copie a <strong>Public Key</strong> e o <strong>Access Token de Produção</strong> no painel{' '}
                                <a href="https://www.mercadopago.com.br/developers/panel/app" target="_blank" rel="noreferrer" style={{ color: '#c2410c', fontWeight: 700 }}>
                                  Mercado Pago Developers
                                </a>
                                . Suas vendas por PIX e Cartão cairão direto na sua conta bancária.
                              </div>
                              <div className="form-group" style={{ marginBottom: 0 }}>
                                <label style={{ fontSize: '0.76rem' }}>Public Key (Produção)</label>
                                <input
                                  type="text"
                                  placeholder="APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                  value={loginData.companyMpPublicKey || ''}
                                  onChange={e => setLoginData({ ...loginData, companyMpPublicKey: e.target.value })}
                                />
                              </div>
                              <div className="form-group" style={{ marginBottom: 0 }}>
                                <label style={{ fontSize: '0.76rem' }}>Access Token (Produção — protegido com AES-256)</label>
                                <input
                                  type="password"
                                  placeholder="APP_USR-0000000000000000-000000-..."
                                  value={loginData.companyMpAccessToken || ''}
                                  onChange={e => setLoginData({ ...loginData, companyMpAccessToken: e.target.value })}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Seleção do Plano Mensal GESTE no ato do cadastro de nova empresa */}
                        {(() => {
                          const regPlanId = normalizePlanId(loginData.selectedPlan || 'basico');
                          const selectedPlanDetails = GESTE_PLANS.find(p => p.id === regPlanId) || GESTE_PLANS[0];
                          return (
                            <div className="register-plan-picker">
                              <div className="register-plan-picker-head">
                                <div>
                                  <div className="register-plan-picker-title">
                                    <IconSparkles size={15} style={{ color: '#FF921C' }} /> Escolha seu Plano Mensal · 30 dias grátis
                                  </div>
                                  <div className="register-plan-picker-sub">
                                    Assinatura mensal sem fidelidade. Teste gratuitamente por 30 dias.
                                  </div>
                                </div>
                              </div>

                              <div className="register-plan-options">
                                {GESTE_PLANS.map(plan => {
                                  const isSel = plan.id === regPlanId;
                                  return (
                                    <button
                                      key={plan.id}
                                      type="button"
                                      className={`register-plan-option ${isSel ? 'selected' : ''}`}
                                      onClick={() => setLoginData({ ...loginData, selectedPlan: plan.id, planBillingMode: 'monthly' })}
                                    >
                                      <div className="register-plan-option-top">
                                        <span className="register-plan-radio" aria-hidden="true">
                                          {isSel && <span className="register-plan-radio-dot" />}
                                        </span>
                                        <div className="register-plan-option-info">
                                          <div className="register-plan-option-name-row">
                                            <strong>{plan.name}</strong>
                                            {plan.badge && (
                                              <span className={`register-plan-mini-badge ${plan.id === 'completo' ? 'dark' : ''}`}>
                                                {plan.badge}
                                              </span>
                                            )}
                                          </div>
                                          <span className="register-plan-option-tag">{plan.tagline}</span>
                                        </div>
                                        <div className="register-plan-option-price">
                                          <strong>R$ {plan.monthlyPrice.toLocaleString('pt-BR')}</strong>
                                          <span>/mês</span>
                                        </div>
                                      </div>

                                      {isSel && (
                                        <div className="register-plan-option-details">
                                          {plan.includesPrev && (
                                            <div className="register-plan-inherits">
                                              Inclui tudo do <strong>{plan.includesPrev}</strong> +
                                            </div>
                                          )}
                                          <ul>
                                            {plan.features.map((feat, i) => (
                                              <li key={i}>
                                                <span className="plan-check-icon"><IconCheck size={11} /></span>
                                                <span>{feat}</span>
                                              </li>
                                            ))}
                                          </ul>
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="register-plan-summary-bar">
                                Selecionado: <strong>{selectedPlanDetails.name}</strong> ({selectedPlanDetails.usersLimit})
                              </div>
                            </div>
                          );
                        })()}
                      </>
                    )}

                    {loginData.companySelect && loginData.companySelect !== 'NEW' && (() => {
                      const chosenComp = companies.find(c => c.cnpj === loginData.companySelect);
                      const compPlan = GESTE_PLANS.find(p => p.id === normalizePlanId(chosenComp?.plan || 'completo')) || GESTE_PLANS[1];
                      return (
                        <div className="register-existing-plan-note">
                          <IconSparkles size={15} style={{ color: '#FF921C', flexShrink: 0 }} />
                          <span>
                            Plano ativo desta empresa: <strong>{compPlan.name}</strong> ({compPlan.tagline}).
                          </span>
                        </div>
                      );
                    })()}
                    {loginData.companySelect !== 'NEW' && (
                      <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                        <label>Seu WhatsApp</label>
                        <input 
                          type="text" 
                          required 
                          placeholder="(00) 00000-0000"
                          value={loginData.phone}
                          onChange={handlePhoneChangeAdmin}
                        />
                      </div>
                    )}
                    {loginData.companySelect !== 'NEW' && (
                      <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                        <label>Cargo (Perfil de Acesso)</label>
                        <input
                          type="text"
                          value="Vendedor"
                          readOnly
                          style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: '#f8fafc', color: '#475569', fontWeight: 600 }}
                        />
                      </div>
                    )}
                  </>
                )}
                {loginMode === 'login' && (
                  <div className="login-forgot-row">
                    <button
                      type="button"
                      disabled={isSendingReset}
                      onClick={handleForgotPassword}
                      className="login-forgot-btn"
                    >
                      {isSendingReset ? 'Enviando e-mail...' : 'Esqueci minha senha'}
                    </button>
                  </div>
                )}
                {authFeedback && loginMode === 'register' && (
                  <div className={`auth-feedback-box ${authFeedback.type}`} style={{ marginBottom: '1rem' }}>
                    <div className="auth-feedback-title">{authFeedback.title}</div>
                    <div>{authFeedback.text}</div>
                  </div>
                )}
                <button type="submit" disabled={isLoggingIn} className="btn-primary login-submit-btn">
                  {isLoggingIn ? 'Enviando código...' : (loginMode === 'login' ? 'Entrar no Sistema' : 'Enviar Código e Cadastrar')}
                </button>
              </form>
              )}
            </div>
            </div>
          </div>
          {!insideApp && <div className="responsive-admin-login-image"></div>}
        </div>
      </div>
    );
  }

  // Acesso imediato sem tela de bloqueio aguardando aprovação do Administrador
  if (false && currentUser && currentUser.approved === false) {
    const insideAppPending = isRunningInAndroidApp();
    return (
      <div className={`login-page-shell ${insideAppPending ? 'is-android-app' : ''}`}>
        <div className="responsive-admin-login-wrapper">
          <div className="responsive-admin-login-form-container">
            <div className="responsive-admin-login-inner" style={{ textAlign: 'center' }}>
              <img src={logo} alt="Logo GESTE" className="login-brand-logo" style={{ margin: '0 auto 1.25rem' }} />
              <div style={{ display: 'inline-block', padding: '0.3rem 0.85rem', borderRadius: '999px', background: '#fff7ed', color: '#c2410c', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.85rem' }}>
                Aguardando Aprovação
              </div>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#111827', margin: '0 0 0.65rem' }}>
                Solicitação enviada!
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.92rem', lineHeight: 1.55, margin: '0 0 1.5rem' }}>
                Por segurança multiempresa, o <strong>Administrador</strong> de <strong>{currentUser.company}</strong> precisa aprovar seu acesso antes de liberar os dados de estoque e vendas.
              </p>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1rem', textAlign: 'left', fontSize: '0.84rem', color: '#475569', marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div><strong>Usuário:</strong> {currentUser.name}</div>
                <div><strong>E-mail:</strong> {currentUser.email}</div>
                <div><strong>Cargo solicitado:</strong> {currentUser.role || 'Vendedor'}</div>
                <div><strong>Empresa:</strong> {currentUser.company} ({currentUser.companyCnpj})</div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn-primary login-submit-btn"
                  onClick={async () => {
                    try {
                      const snap = await getDoc(doc(db, 'users', currentUser.email));
                      if (snap.exists() && snap.data().approved !== false) {
                        setCurrentUser({ ...snap.data(), email: currentUser.email });
                      } else {
                        alert('Sua solicitação ainda está aguardando aprovação do Administrador.');
                      }
                    } catch (e) {
                      alert('Não foi possível verificar agora. Tente novamente.');
                    }
                  }}
                >
                  Verificar se já fui aprovado
                </button>
                {auth.currentUser && !auth.currentUser.emailVerified && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ width: '100%', justifyContent: 'center', borderRadius: '12px', padding: '0.8rem' }}
                    onClick={async () => {
                      try {
                        auth.languageCode = 'pt-BR';
                        await sendEmailVerification(auth.currentUser);
                        alert('E-mail de confirmação reenviado! Confira sua caixa de entrada e spam.');
                      } catch {
                        alert('Aguarde alguns instantes antes de reenviar.');
                      }
                    }}
                  >
                    Reenviar e-mail de confirmação
                  </button>
                )}
                <button
                  type="button"
                  className="btn-danger"
                  style={{ width: '100%', justifyContent: 'center', borderRadius: '12px', padding: '0.8rem' }}
                  onClick={async () => {
                    try { await signOut(auth); } catch {}
                    localStorage.removeItem('controle_user');
                    setCurrentUser(null);
                  }}
                >
                  Sair
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pendingServiceOrdersCount = serviceOrders.filter(os => os.status === 'Agendada' || os.status === 'Em Execução').length;
  const openSupportTicketsCount = supportTickets.filter(t => t.status !== 'Resolvido').length;
  const openSystemIncidentsCount = systemIncidents.filter(i => i.status !== 'Resolvido').length;
  const pendingProductQuestionsCount = productQuestions.filter(q => !q.answer).length;
  const totalOpenSupportAndIncidents = openSupportTicketsCount + openSystemIncidentsCount + pendingProductQuestionsCount;
  const navTabs = [
    { id: 'produtos', title: 'Produtos', subtitle: 'Catálogo de produtos', Icon: IconPackage },
    { id: 'estoque', title: 'Estoque Atual', subtitle: 'Visão geral', Icon: IconLayoutGrid },
    { id: 'movimentacoes', title: 'Histórico de Movimentações', subtitle: 'Entradas e saídas', Icon: IconArrowLeftRight },
    { id: 'relatorios', title: 'Relatórios e Indicadores', subtitle: 'Curva ABC e mais', Icon: IconTrendingUp },
    { id: 'compras', title: 'Compras', subtitle: 'Reposição de estoque', Icon: IconShoppingBag },
    { id: 'crm', title: 'Vendas', subtitle: 'Gestão de vendas', Icon: IconBadgeDollar },
    { id: 'pedidos', title: 'Pedidos Solicitados', subtitle: 'Pedidos abertos', Icon: IconClipboardList, hasBadge: hasUnreadAdmin },
    { id: 'suporte', title: 'Suporte e Falhas', subtitle: 'Chamados, perguntas e erros', Icon: IconMessageCircle, hasBadge: totalOpenSupportAndIncidents > 0 },
    { id: 'sistema', title: 'Sistema', subtitle: 'Configurações gerais', Icon: IconSettings },
  ];
  const activeTabInfo = activeTab === 'hub'
    ? { id: 'hub', title: 'Menu e Perfil', subtitle: 'Sua conta e módulos' }
    : activeTab === 'perfil'
      ? { id: 'perfil', title: 'Meu Perfil', subtitle: 'Dados pessoais, empresa e acesso' }
      : activeTab === 'planos'
        ? { id: 'planos', title: 'Planos e Upgrade', subtitle: 'Escolha o pacote ideal para o crescimento da sua empresa' }
        : (navTabs.find(t => t.id === activeTab) || navTabs[1]);
  const insideApp = isRunningInAndroidApp();

  // Pacote ativo e status dos 30 dias grátis da empresa
  const activeCompanyRecord = companies.find(c =>
    (c.cnpj || '').replace(/\D/g, '') === (currentUser.companyCnpj || currentUser.cnpj || '').replace(/\D/g, '')
  );
  const currentPlanId = normalizePlanId(activeCompanyRecord?.plan || currentUser.plan || 'completo');
  const currentPlanObj = GESTE_PLANS.find(p => p.id === currentPlanId) || GESTE_PLANS[1];
  const todayIsoDate = new Date().toLocaleDateString('en-CA');
  const todayOrdersCount = deals.filter(d => {
    const dt = d.date || d.createdAt;
    if (!dt) return false;
    try { return new Date(dt).toLocaleDateString('en-CA') === todayIsoDate; } catch { return false; }
  }).length;
  // Todos os recursos, apps Android e pedidos diários 100% liberados (sem bloqueios de planos de assinatura)
  const dailyOrdersLimit = null;
  const planAllowsApps = true;
  const planStatus = 'active';
  const trialEndsAtRaw = null;
  const trialDaysLeft = 0;
  const isTrialActive = false;
  const isTrialExpired = false;

  const isTabLocked = () => false;
  const getRequiredPlanForTab = (tabId) => {
    const reqId = TAB_MIN_PLAN[tabId] || 'infinito';
    return GESTE_PLANS.find(p => p.id === reqId) || GESTE_PLANS[GESTE_PLANS.length - 1];
  };

  // Pagamento online PIX direto na tela (Mercado Pago) com ativação automática do pacote
  const handlePayAndActivatePlan = async (targetPlan) => {
    const billingMode = 'monthly';
    setIsPayingPlan(true);
    setPlanPaymentFeedback(null);
    try {
      const amount = targetPlan.monthlyPrice;
      const modeLabel = 'Assinatura Mensal';
      const fullName = (currentUser.name || 'Cliente GESTE').trim();
      const parts = fullName.split(/\s+/);
      const firstName = parts[0] || 'Cliente';
      const lastName = parts.slice(1).join(' ') || 'GESTE';

      const res = await fetch('https://geste.app.br/mp-api/v1/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Payment-Scope': 'platform_plan',
          'X-Idempotency-Key': `PLAN-${targetPlan.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        },
        body: JSON.stringify({
          transaction_amount: Number(amount.toFixed(2)),
          description: `${targetPlan.name} (${modeLabel}) - ${currentUser.company || 'GESTE'}`,
          payment_method_id: 'pix',
          payer: {
            email: currentUser.email || 'cliente@geste.com.br',
            first_name: firstName,
            last_name: lastName,
          }
        })
      });

      const rawText = await res.text();
      let data = {};
      try { data = JSON.parse(rawText); } catch {}

      if (res.ok && data.status === 'pending' && data.point_of_interaction?.transaction_data) {
        const transData = data.point_of_interaction.transaction_data;
        setPlanPixPayment({
          id: data.id,
          qrCode: transData.qr_code,
          qrCodeBase64: transData.qr_code_base64,
          total: amount,
          targetPlan,
          billingMode,
        });
      } else if (res.status === 503) {
        setPlanPaymentFeedback({
          type: 'error',
          text: 'Configure a variável MP_ACCESS_TOKEN nas variáveis de ambiente do serviço GESTE no Render para gerar o PIX.'
        });
      } else {
        const cause = Array.isArray(data.cause) && data.cause[0]?.description ? ` (${data.cause[0].description})` : '';
        setPlanPaymentFeedback({
          type: 'error',
          text: `Não foi possível gerar o PIX agora: ${data.message || `HTTP ${res.status}`}${cause}`
        });
      }
    } catch (err) {
      console.error('Erro ao gerar PIX do plano:', err);
      setPlanPaymentFeedback({
        type: 'error',
        text: 'Erro de conexão ao gerar o PIX. Tente novamente em instantes.'
      });
    } finally {
      setIsPayingPlan(false);
    }
  };

  const handleRequestPlanUpgrade = (targetPlan) => {
    const priceLabel = `R$ ${targetPlan.monthlyPrice.toLocaleString('pt-BR')}/mês`;
    const msg = `Olá! Tenho interesse na assinatura *${targetPlan.name}* (${priceLabel}) para a empresa *${currentUser.company || 'Minha Empresa'}* (CNPJ: ${currentUser.companyCnpj || currentUser.cnpj || 'não informado'}).`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const handleAdminChangeCompanyPlan = async (newPlanId, newStatus = 'active') => {
    if (!isAdmin) return;
    setIsUpdatingPlan(true);
    try {
      const targetDocId = activeCompanyRecord?.id || (currentUser.companyCnpj || currentUser.cnpj || '').replace(/\D/g, '');
      const nowIso = new Date().toISOString();
      if (targetDocId) {
        await setDoc(doc(db, 'companies', targetDocId), {
          plan: newPlanId,
          planStatus: newStatus,
          planUpdatedAt: nowIso,
          name: activeCompanyRecord?.name || currentUser.company || 'Empresa',
          cnpj: activeCompanyRecord?.cnpj || currentUser.companyCnpj || currentUser.cnpj || '',
        }, { merge: true });
      }
      const cleanEmail = (currentUser.email || '').trim().toLowerCase();
      if (cleanEmail) {
        await setDoc(doc(db, 'users', cleanEmail), { plan: newPlanId, planStatus: newStatus }, { merge: true });
      }
      const nextUser = { ...currentUser, plan: newPlanId, planStatus: newStatus };
      setCurrentUser(nextUser);
      try { localStorage.setItem('controle_user', JSON.stringify(nextUser)); } catch {}
    } catch (err) {
      console.error('Erro ao alterar plano:', err);
      alert('Não foi possível alterar o plano da empresa. Tente novamente.');
    } finally {
      setIsUpdatingPlan(false);
    }
  };

  const syncTempProfileFromUser = () => {
    setTempProfile({
      name: currentUser.name || '',
      role: currentUser.role || 'Vendedor',
      company: currentUser.company || '',
      companyCnpj: currentUser.companyCnpj || currentUser.cnpj || ''
    });
  };

  const handleOpenProfileModal = () => {
    syncTempProfileFromUser();
    setProfileFeedback(null);
    setIsProfileMenuOpen(false);
    setIsProfileModalOpen(true);
  };

  const handleOpenProfilePage = () => {
    syncTempProfileFromUser();
    setProfileFeedback(null);
    setIsProfileMenuOpen(false);
    setIsMobileMenuOpen(false);
    setActiveTab('perfil');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveProfile = async (closeModal = false) => {
    const cleanEmail = (currentUser?.email || loginData?.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      setProfileFeedback({ type: 'error', text: 'Não foi possível identificar o e-mail da conta.' });
      return;
    }
    setIsSavingProfile(true);
    setProfileFeedback(null);
    try {
      const userRef = doc(db, 'users', cleanEmail);
      const updatedFields = {
        name: (tempProfile.name || '').trim() || currentUser.name,
        role: currentUser.role || 'Vendedor',
        company: (tempProfile.company || '').trim() || currentUser.company,
        companyCnpj: tempProfile.companyCnpj || '',
        cnpj: tempProfile.companyCnpj || ''
      };
      await setDoc(userRef, updatedFields, { merge: true });
      const nextUser = { ...currentUser, ...updatedFields };
      setCurrentUser(nextUser);
      try { localStorage.setItem('controle_user', JSON.stringify(nextUser)); } catch {}
      setProfileFeedback({ type: 'success', text: 'Dados do perfil salvos com sucesso!' });
      if (closeModal) {
        setIsProfileModalOpen(false);
      }
    } catch (e) {
      console.error(e);
      setProfileFeedback({ type: 'error', text: 'Erro ao atualizar o perfil. Tente novamente.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    setIsMobileMenuOpen(false);
    setIsProfileMenuOpen(false);
    try { await signOut(auth); } catch {}
    localStorage.removeItem('controle_user');
    setCurrentUser(null);
  };

  const sidebarGroups = [
    {
      label: 'Operação',
      items: ['produtos', 'estoque', 'movimentacoes', 'pedidos', 'suporte']
    },
    {
      label: 'Comercial',
      items: ['crm', 'compras', 'relatorios']
    },
    {
      label: 'Conta e Sistema',
      items: ['perfil', 'sistema']
    }
  ];

  return (
    <div className={`app-container ${insideApp ? 'is-android-app' : ''}`}>
      {/* Mobile Topbar: no SITE mobile tem hambúrguer (☰) + gaveta; no APP Android não tem hambúrguer e usa barra inferior */}
      <div className="mobile-topbar">
        {!insideApp && (
          <button
            type="button"
            className="mobile-menu-trigger"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Abrir menu de navegação"
          >
            <IconMenu size={22} />
          </button>
        )}

        <div className="mobile-topbar-brand">
          <img src={logo} alt="Logo GESTE" className="mobile-topbar-logo" />
          <div className="mobile-topbar-titles">
            <span className="mobile-topbar-name">{activeTabInfo.title}</span>
            <span className="mobile-topbar-section">{currentUser.company || 'GESTE Gestão'}</span>
          </div>
        </div>

        <div className="mobile-topbar-actions">
          <button
            type="button"
            className="mobile-topbar-bell"
            onClick={() => setShowNotifications(true)}
            aria-label="Alertas e notificações"
          >
            <IconBell size={20} />
            {totalAdminBellCount > 0 && (
              <span className="mobile-bell-badge">{totalAdminBellCount > 99 ? '99+' : totalAdminBellCount}</span>
            )}
          </button>

          {insideApp && (
            <button
              type="button"
              className="mobile-topbar-avatar"
              onClick={() => {
                setActiveTab('hub');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-label="Meu Perfil e Menu"
            >
              {profileImage ? (
                <img src={profileImage} alt="Perfil" />
              ) : (
                (currentUser.name || 'G').charAt(0).toUpperCase()
              )}
            </button>
          )}
        </div>
      </div>

      {/* Gaveta Lateral Mobile: SOMENTE no navegador mobile (fora do APK) */}
      {!insideApp && (
        <>
          <div
            className={`mobile-drawer-backdrop ${isMobileMenuOpen ? 'open' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
            aria-hidden={!isMobileMenuOpen}
          />
          <aside
            className={`mobile-sidebar-drawer ${isMobileMenuOpen ? 'open' : ''}`}
            aria-label="Menu principal"
          >
            <div className="mobile-sidebar-header">
              <button
                type="button"
                className="mobile-drawer-close"
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label="Fechar menu"
              >
                <IconClose size={18} />
              </button>
              <div className="mobile-sidebar-brand">
                <img src={logo} alt="Logo GESTE" className="mobile-sidebar-logo" />
                <div className="mobile-sidebar-brand-title">GESTE</div>
                <div className="mobile-sidebar-brand-sub">CONTROLE DE ESTOQUE</div>
              </div>
            </div>

            <nav className="mobile-sidebar-nav">
              {navTabs.map(({ id, title, Icon, hasBadge }) => {
                const isActive = activeTab === id;
                const locked = isTabLocked(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`mobile-sidebar-item ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab(id);
                      setIsMobileMenuOpen(false);
                    }}
                  >
                    <Icon size={19} className="mobile-sidebar-icon" />
                    <span className="mobile-sidebar-label">{title}</span>
                    {locked && <IconLock size={14} style={{ opacity: 0.6 }} />}
                    {!locked && hasBadge && <span className="mobile-sidebar-dot" />}
                  </button>
                );
              })}
            </nav>

            <div className="mobile-sidebar-footer">
              <div className="mobile-sidebar-user-card">
                <button
                  type="button"
                  className="mobile-sidebar-avatar"
                  onClick={() => fileInputRef.current?.click()}
                  title="Alterar foto de perfil"
                >
                  {profileImage ? (
                    <img src={profileImage} alt="Perfil" />
                  ) : (
                    (currentUser.name || 'G').charAt(0).toUpperCase()
                  )}
                </button>
                <div
                  className="mobile-sidebar-user-info"
                  onClick={handleOpenProfilePage}
                >
                  <div className="mobile-sidebar-user-name">{currentUser.name}</div>
                  <div className="mobile-sidebar-user-role">{currentUser.role || 'Vendedor'}</div>
                </div>
                <button
                  type="button"
                  className="mobile-sidebar-settings-btn"
                  onClick={handleOpenProfilePage}
                  aria-label="Editar perfil"
                  title="Editar perfil"
                >
                  <IconEdit size={17} />
                </button>
              </div>

              <a
                href="/GESTE-Gestao.apk"
                download="GESTE-Gestao.apk"
                className="mobile-sidebar-apk-link"
                onClick={() => {
                  try { localStorage.setItem('geste_gestao_app_banner_hidden', 'downloaded'); } catch {}
                  setIsMobileMenuOpen(false);
                }}
              >
                <IconSmartphone size={17} />
                <span>Baixar App Android</span>
              </a>

              <button
                type="button"
                className="mobile-sidebar-logout"
                onClick={handleLogout}
              >
                <IconLogOut size={17} />
                <span>Sair</span>
              </button>
            </div>
          </aside>
        </>
      )}

      {planAllowsApps && <AppInstallBanner />}

      {/* Barra Inferior Fixa: EXCLUSIVA do aplicativo Android (APK) */}
      {insideApp && (
        <nav className="mobile-bottom-nav" aria-label="Navegação do aplicativo">
          {[
            { id: 'estoque', label: 'Estoque', Icon: IconLayoutGrid },
            { id: 'produtos', label: 'Produtos', Icon: IconPackage },
            { id: 'movimentacoes', label: 'Histórico', Icon: IconArrowLeftRight },
            { id: 'crm', label: 'Vendas', Icon: IconBadgeDollar },
          ].map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                className={`mobile-bottom-nav-item ${isActive ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <Icon size={20} />
                <span>{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            className={`mobile-bottom-nav-item ${['hub', 'relatorios', 'compras', 'pedidos', 'sistema'].includes(activeTab) ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('hub');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            style={{ position: 'relative' }}
          >
            <IconUser size={20} />
            <span>Menu</span>
            {hasUnreadAdmin && <span className="mobile-bottom-nav-dot" />}
          </button>
        </nav>
      )}

      {/* Input oculto de foto de perfil (compartilhado entre sidebar, header e página Meu Perfil) */}
      <input 
        type="file" 
        accept="image/*" 
        ref={fileInputRef} 
        style={{ display: 'none' }} 
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setProfileImage(URL.createObjectURL(file));
          }
        }} 
      />

      {/* Sidebar Lateral Fixa (Desktop e Tablet >= 768px — fora do APK) */}
      {!insideApp && (
        <aside className="desktop-sidebar" aria-label="Navegação lateral">
          <div className="desktop-sidebar-brand">
            <img src={logo} alt="Logo GESTE" className="desktop-sidebar-logo" />
            <div className="desktop-sidebar-brand-text">
              <span className="desktop-sidebar-title">GESTE</span>
              <span className="desktop-sidebar-company" title={currentUser.company}>
                {currentUser.company || 'Controle de Estoque'}
              </span>
            </div>
          </div>

          <nav className="desktop-sidebar-nav">
            {sidebarGroups.map((group) => (
              <div key={group.label} className="desktop-sidebar-group">
                <div className="desktop-sidebar-group-label">{group.label}</div>
                {group.items.map((itemId) => {
                  if (itemId === 'planos') {
                    const isActive = activeTab === 'planos';
                    return (
                      <button
                        key="planos"
                        type="button"
                        className={`desktop-sidebar-link upgrade-highlight ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          setActiveTab('planos');
                          setIsProfileMenuOpen(false);
                        }}
                      >
                        <IconSparkles size={18} className="desktop-sidebar-link-icon" />
                        <span className="desktop-sidebar-link-text">Planos e Upgrade</span>
                        <span className="desktop-sidebar-plan-tag">{currentPlanObj.name.replace('GESTE ', '')}</span>
                      </button>
                    );
                  }
                  if (itemId === 'perfil') {
                    const isActive = activeTab === 'perfil';
                    return (
                      <button
                        key="perfil"
                        type="button"
                        className={`desktop-sidebar-link ${isActive ? 'active' : ''}`}
                        onClick={handleOpenProfilePage}
                      >
                        <IconUser size={18} className="desktop-sidebar-link-icon" />
                        <span className="desktop-sidebar-link-text">Meu Perfil</span>
                      </button>
                    );
                  }
                  const tab = navTabs.find(t => t.id === itemId);
                  if (!tab) return null;
                  const TabIcon = tab.Icon;
                  const isActive = activeTab === tab.id;
                  const locked = isTabLocked(tab.id);
                  const showSystemBadge = tab.id === 'sistema' && isAdmin && pendingApprovals.length > 0;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`desktop-sidebar-link ${isActive ? 'active' : ''} ${locked ? 'locked' : ''}`}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setIsProfileMenuOpen(false);
                      }}
                    >
                      <TabIcon size={18} className="desktop-sidebar-link-icon" />
                      <span className="desktop-sidebar-link-text">{tab.title}</span>
                      {locked && <IconLock size={14} className="desktop-sidebar-lock-icon" />}
                      {!locked && tab.hasBadge && <span className="desktop-sidebar-badge-dot" />}
                      {showSystemBadge && (
                        <span className="desktop-sidebar-badge-count">{pendingApprovals.length}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="desktop-sidebar-footer">
            <button
              type="button"
              className={`desktop-sidebar-account ${activeTab === 'perfil' ? 'active' : ''}`}
              onClick={handleOpenProfilePage}
              title="Abrir Meu Perfil para editar seus dados"
            >
              <div className="desktop-sidebar-account-avatar">
                {profileImage ? (
                  <img src={profileImage} alt="Perfil" />
                ) : (
                  (currentUser.name || 'G').charAt(0).toUpperCase()
                )}
              </div>
              <div className="desktop-sidebar-account-info">
                <div className="desktop-sidebar-account-name">{currentUser.name}</div>
                <div className="desktop-sidebar-account-role">{currentUser.role || 'Vendedor'}</div>
              </div>
              <span className="desktop-sidebar-edit-pill" aria-hidden="true">
                <IconEdit size={14} />
              </span>
            </button>

            <button
              type="button"
              className="desktop-sidebar-logout"
              onClick={handleLogout}
              title="Sair do sistema"
            >
              <IconLogOut size={16} />
              <span>Sair da conta</span>
            </button>
          </div>
        </aside>
      )}

      {/* Área Principal (Desktop: coluna direita com header plano + conteúdo alinhado; Mobile/APK: display contents) */}
      <div className="desktop-workspace">
      {/* Header Plano Desktop (>= 768px) */}
      <header className="desktop-header">
        <div className="desktop-header-left">
          <h1 className="desktop-header-page-title">{activeTabInfo.title}</h1>
          <span className="desktop-header-subtitle">
            {activeTabInfo.subtitle}
            {currentUser.company ? ` · ${currentUser.company}` : ''}
          </span>
        </div>

        <div className="desktop-header-right">
          <button
            type="button"
            className="desktop-header-icon-btn"
            onClick={() => setShowNotifications(true)}
            title="Alertas de estoque e notificações"
            aria-label="Alertas e notificações"
          >
            <IconBell size={19} />
            {totalAdminBellCount > 0 && (
              <span className="desktop-header-bell-badge">{totalAdminBellCount > 99 ? '99+' : totalAdminBellCount}</span>
            )}
          </button>

          {/* Menu Interativo do Perfil (com seta clara e dropdown) */}
          <div className="desktop-profile-menu-wrap">
            <button
              type="button"
              className={`desktop-profile-trigger ${isProfileMenuOpen ? 'open' : ''}`}
              onClick={() => setIsProfileMenuOpen(prev => !prev)}
              aria-expanded={isProfileMenuOpen}
              aria-haspopup="menu"
              title="Abrir menu do perfil"
            >
              <div className="desktop-profile-avatar">
                {profileImage ? (
                  <img src={profileImage} alt="Perfil" />
                ) : (
                  (currentUser.name || 'G').charAt(0).toUpperCase()
                )}
              </div>
              <div className="desktop-profile-meta">
                <span className="desktop-profile-name">{currentUser.name}</span>
                <span className="desktop-profile-role">{currentUser.role || 'Vendedor'}</span>
              </div>
              <IconChevronDown size={16} className={`desktop-profile-chevron ${isProfileMenuOpen ? 'open' : ''}`} />
            </button>

            {isProfileMenuOpen && (
              <>
                <div
                  className="desktop-profile-backdrop"
                  onClick={() => setIsProfileMenuOpen(false)}
                />
                <div className="desktop-profile-dropdown" role="menu">
                  <div className="desktop-profile-dropdown-header">
                    <div className="desktop-profile-dropdown-name">{currentUser.name}</div>
                    <div className="desktop-profile-dropdown-email">{currentUser.email}</div>
                    <div className="desktop-profile-dropdown-company">
                      {currentUser.company} {currentUser.companyCnpj || currentUser.cnpj ? `· ${currentUser.companyCnpj || currentUser.cnpj}` : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="desktop-profile-dropdown-item"
                    onClick={handleOpenProfilePage}
                  >
                    <IconEdit size={16} />
                    <span>Meu Perfil e Dados</span>
                  </button>

                  <button
                    type="button"
                    className="desktop-profile-dropdown-item"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                  >
                    <IconCamera size={16} />
                    <span>Alterar Foto</span>
                  </button>

                  <button
                    type="button"
                    className="desktop-profile-dropdown-item"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      setActiveTab('sistema');
                    }}
                  >
                    <IconSettings size={16} />
                    <span>Configurações do Sistema</span>
                  </button>

                  <div className="desktop-profile-dropdown-divider" />

                  <button
                    type="button"
                    className="desktop-profile-dropdown-item danger"
                    onClick={handleLogout}
                  >
                    <IconLogOut size={16} />
                    <span>Sair da Conta</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="desktop-workspace-body">
      {/* Faixa Unificada de Indicadores */}
      {activeTab !== 'hub' && activeTab !== 'perfil' && activeTab !== 'planos' && (
      <div className="stats-container">
        <div className="stat-card glass-panel">
          <div className="stat-icon-badge orange" aria-hidden="true">
            <IconPackage size={18} />
          </div>
          <div className="stat-card-body">
            <span className="stat-title">Total de Produtos (SKUs)</span>
            <span className="stat-value">{totalItems}</span>
          </div>
        </div>
        <div className="stat-card glass-panel">
          <div className="stat-icon-badge slate" aria-hidden="true">
            <IconLayers size={18} />
          </div>
          <div className="stat-card-body">
            <span className="stat-title">Itens Físicos</span>
            <span className="stat-value">{totalQuantity}</span>
          </div>
        </div>
        <div className="stat-card glass-panel">
          <div className="stat-icon-badge alert" aria-hidden="true">
            <IconAlertTriangle size={18} />
          </div>
          <div className="stat-card-body">
            <span className="stat-title">Estoque Baixo / Crítico</span>
            <span className="stat-value" style={{ display: 'flex', gap: '0.4rem', alignItems: 'baseline' }}>
              <span style={{ color: 'var(--warning)' }} title="Estoque Baixo">{lowStockItems}</span>
              <span style={{ color: '#cbd5e1', fontSize: '1.1rem', fontWeight: 500 }}>/</span>
              <span style={{ color: 'var(--danger)' }} title="Estoque Crítico">{criticalStockItems}</span>
            </span>
          </div>
        </div>
      </div>
      )}

      {/* Faixa de Período de Teste Grátis (30 dias) */}
      {isTrialActive && (
        <div className="trial-status-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <IconSparkles size={17} style={{ color: '#FF921C', flexShrink: 0 }} />
            <span>
              <strong>Teste grátis ativo ({trialDaysLeft} {trialDaysLeft === 1 ? 'dia restante' : 'dias restantes'})</strong> no pacote <strong>{currentPlanObj.name}</strong>. Ative seu plano antes do vencimento para continuar sem interrupções.
            </span>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', borderRadius: '9px' }}
            onClick={() => setActiveTab('planos')}
          >
            Ativar Plano Agora
          </button>
        </div>
      )}

      {/* Alerta visível de Novas Vendas / Compras Online na Vitrine */}
      {newOnlineSaleDeals.length > 0 && (
        <div className="pending-approvals-banner" style={{ background: '#ecfdf5', borderColor: '#6ee7b7', color: '#065f46' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <IconShoppingBag size={18} style={{ color: '#059669', flexShrink: 0 }} />
            <span>
              <strong>
                {newOnlineSaleDeals.length === 1
                  ? `Nova venda recebida! R$ ${Number(newOnlineSaleDeals[0]?.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : `${newOnlineSaleDeals.length} novas vendas recebidas na loja online!`}
              </strong>
              {' '}({newOnlineSaleDeals[0]?.client || 'Cliente'})
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', borderRadius: '9px', background: '#059669', color: '#ffffff', border: 'none', fontWeight: 700, cursor: 'pointer' }}
              onClick={() => handleViewSaleFromNotif(newOnlineSaleDeals[0].id)}
            >
              Ver Pedido
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem', borderRadius: '9px', background: '#ffffff' }}
              onClick={() => { setAdminNotifTab('vendas'); setShowNotifications(true); }}
            >
              Ver Vendas
            </button>
          </div>
        </div>
      )}

      {/* Alerta visível de Mensagens de Clientes aguardando resposta */}
      {unreadClientMsgDeals.length > 0 && (
        <div className="pending-approvals-banner" style={{ background: '#eff6ff', borderColor: '#93c5fd', color: '#1e3a8a' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <IconMessageCircle size={18} style={{ color: '#2563eb', flexShrink: 0 }} />
            <span>
              <strong>
                {unreadClientMsgDeals.length === 1
                  ? '1 cliente enviou mensagem aguardando resposta'
                  : `${unreadClientMsgDeals.length} clientes enviaram mensagens aguardando resposta`}
              </strong>
              {' '}({unreadClientMsgDeals[0]?.client || 'Cliente'})
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', borderRadius: '9px' }}
              onClick={() => handleOpenClientChatFromNotif(unreadClientMsgDeals[0].id)}
            >
              Responder Agora
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem', borderRadius: '9px', background: '#ffffff' }}
              onClick={() => { setAdminNotifTab('mensagens'); setShowNotifications(true); }}
            >
              Ver Todas
            </button>
          </div>
        </div>
      )}

      {/* Aviso de Aprovações Pendentes (exclusivo Administrador) */}
      {isAdmin && pendingApprovals.length > 0 && (
        <div className="pending-approvals-banner">
          <span>
            <strong>{pendingApprovals.length} {pendingApprovals.length === 1 ? 'novo cadastro aguardando' : 'novos cadastros aguardando'} aprovação</strong> para acessar {currentUser.company}.
          </span>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', borderRadius: '10px' }}
            onClick={() => setActiveTab('sistema')}
          >
            Revisar Equipe
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="main-content">
        <nav className="main-nav-tabs">
          {navTabs.map(({ id, title, subtitle, Icon, hasBadge }) => (
            <button 
              key={id}
              className={`nav-tab-item ${activeTab === id ? 'active' : ''}`}
              onClick={() => setActiveTab(id)}
              style={{ position: 'relative' }}
            >
              <div className="nav-tab-icon"><Icon size={18} /></div>
              <div className="nav-tab-content">
                <span className="nav-tab-title">{title}</span>
                <span className="nav-tab-subtitle">{subtitle}</span>
              </div>
              {hasBadge && (
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--danger)', display: 'inline-block' }} />
              )}
            </button>
          ))}
        </nav>

        {/* Tela de Bloqueio quando os 30 dias grátis terminam (exibe automaticamente até pagar/ativar) */}
        {isTrialExpired && activeTab !== 'planos' && activeTab !== 'perfil' && (
          <div className="plan-lock-gate">
            <div className="plan-lock-icon-wrap">
              <IconLock size={28} />
            </div>
            <span className="plan-lock-pill">Período de 30 dias grátis encerrado</span>
            <h2>Ative o {currentPlanObj.name} para continuar usando</h2>
            <p>
              Os 30 dias gratuitos da empresa <strong>{currentUser.company}</strong> terminaram. Seus produtos, estoque e histórico continuam 100% salvos — basta concluir o pagamento abaixo para liberar o acesso imediatamente.
            </p>
            <div className="plan-lock-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={isPayingPlan}
                onClick={() => handlePayAndActivatePlan(currentPlanObj, planBillingView)}
              >
                <IconSparkles size={16} /> {isPayingPlan ? 'Abrindo pagamento...' : `Pagar e Ativar ${currentPlanObj.name}`}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveTab('planos')}
              >
                Trocar de pacote
              </button>
            </div>
          </div>
        )}

        {/* Tela Dedicada de Planos & Assinatura Mensal (2 Planos GESTE) */}
        {activeTab === 'planos' && (
          <div className="plans-page">
            {planPaymentFeedback && (
              <div className={`auth-feedback-box ${planPaymentFeedback.type}`} style={{ marginBottom: 0 }}>
                {planPaymentFeedback.text}
              </div>
            )}

            {/* [TEMP_PLAN_TESTER_START] Simulador temporário de teste de planos — fácil de remover depois */}
            {isAdmin && (
              <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: '14px', padding: '0.95rem 1.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.82rem', color: '#78350f', lineHeight: 1.45 }}>
                  <strong>Simulador de Planos (Modo Teste Temporário):</strong> alterne instantaneamente entre os 2 planos abaixo para testar como o painel, o limite de <strong>30 pedidos/dia</strong> na loja e o acesso aos Apps Android se comportam.
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={isUpdatingPlan}
                    onClick={() => handleAdminChangeCompanyPlan('basico', 'active')}
                    style={{
                      padding: '0.48rem 0.9rem',
                      borderRadius: '9px',
                      border: currentPlanObj.id === 'basico' ? '2px solid #c2410c' : '1px solid #d97706',
                      background: currentPlanObj.id === 'basico' ? '#c2410c' : '#ffffff',
                      color: currentPlanObj.id === 'basico' ? '#ffffff' : '#92400e',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    {currentPlanObj.id === 'basico' ? '✓ Testando: Básico (30/dia)' : 'Testar Plano Básico'}
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingPlan}
                    onClick={() => handleAdminChangeCompanyPlan('completo', 'active')}
                    style={{
                      padding: '0.48rem 0.9rem',
                      borderRadius: '9px',
                      border: currentPlanObj.id === 'completo' ? '2px solid #0f172a' : '1px solid #334155',
                      background: currentPlanObj.id === 'completo' ? '#0f172a' : '#ffffff',
                      color: currentPlanObj.id === 'completo' ? '#ffffff' : '#0f172a',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    {currentPlanObj.id === 'completo' ? '✓ Testando: Completo (Ilimitado)' : 'Testar Plano Completo'}
                  </button>
                </div>
              </div>
            )}
            {/* [TEMP_PLAN_TESTER_END] */}

            <div className="plans-hero-card">
              <div className="plans-hero-left">
                <span className="plans-current-badge">
                  <IconSparkles size={14} /> {isTrialActive ? `Teste grátis (${trialDaysLeft}d) · ${currentPlanObj.name}` : isTrialExpired ? `Teste expirado · ${currentPlanObj.name}` : `Assinatura ativa: ${currentPlanObj.name}`}
                </span>
                <h2>Assinatura Mensal GESTE · 30 dias grátis para testar</h2>
                <p>
                  Todas as funcionalidades da plataforma ficam liberadas desde o primeiro dia. Escolha entre o <strong>Plano Básico</strong> (até 30 pedidos/dia, sem aplicativos) ou o <strong>Plano Completo</strong> (tudo ilimitado + Apps Android e Push 24h).
                </p>
              </div>
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.85rem 1.1rem', minWidth: '210px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>Uso Diário da Empresa</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a', marginTop: '0.2rem' }}>
                  {dailyOrdersLimit
                    ? `${todayOrdersCount} / ${dailyOrdersLimit} pedidos hoje`
                    : `${todayOrdersCount} pedidos hoje · Ilimitado`}
                </div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: planAllowsApps ? '#15803d' : '#b45309', marginTop: '0.2rem' }}>
                  Apps Android e Push: {planAllowsApps ? 'Liberados' : 'Exclusivo do Completo'}
                </div>
              </div>
            </div>

            {/* Grade dos 2 Planos Mensais */}
            <div className="plans-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
              {GESTE_PLANS.map((plan) => {
                const isCurrent = plan.id === currentPlanObj.id;
                const isHigher = plan.order > currentPlanObj.order;

                return (
                  <div
                    key={plan.id}
                    className={`plan-card ${plan.id === 'completo' ? 'ultimate featured' : ''} ${isCurrent ? 'current' : ''}`}
                  >
                    <div className="plan-card-top">
                      <div className="plan-card-header-row">
                        <span className="plan-step-pill">Plano {plan.order}</span>
                        {plan.badge && (
                          <span className={`plan-highlight-badge ${plan.id === 'completo' ? 'dark' : ''}`}>
                            {plan.badge}
                          </span>
                        )}
                      </div>

                      <h3 className="plan-name">{plan.name}</h3>
                      <p className="plan-tagline">{plan.tagline}</p>

                      <div className="plan-price-block">
                        <span className="plan-currency">R$</span>
                        <span className="plan-amount">{plan.monthlyPrice.toLocaleString('pt-BR')}</span>
                        <span className="plan-period">/mês</span>
                      </div>
                      <div className="plan-alt-price">
                        Assinatura mensal · sem fidelidade · liberação instantânea via PIX
                      </div>
                    </div>

                    <div className="plan-card-body">
                      {plan.includesPrev && (
                        <div className="plan-inherits-pill">
                          Tudo do <strong>{plan.includesPrev}</strong> +
                        </div>
                      )}
                      <ul className="plan-features-list">
                        {plan.features.map((feat, idx) => (
                          <li key={idx}>
                            <span className="plan-check-icon"><IconCheck size={13} /></span>
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="plan-card-footer">
                      {isCurrent && planStatus === 'active' ? (
                        <button type="button" className="plan-cta-btn current" disabled>
                          Assinatura Ativa
                        </button>
                      ) : isCurrent && (isTrialActive || isTrialExpired) ? (
                        <button
                          type="button"
                          className="plan-cta-btn primary"
                          disabled={isPayingPlan}
                          onClick={() => handlePayAndActivatePlan(plan)}
                        >
                          {isPayingPlan ? 'Gerando PIX...' : `Assinar ${plan.name.replace('GESTE ', '')} Agora`}
                        </button>
                      ) : isHigher ? (
                        <button
                          type="button"
                          className="plan-cta-btn primary"
                          disabled={isPayingPlan}
                          onClick={() => handlePayAndActivatePlan(plan)}
                        >
                          {isPayingPlan ? 'Gerando PIX...' : `Fazer Upgrade para ${plan.name.replace('GESTE ', '')}`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="plan-cta-btn muted"
                          onClick={() => handleRequestPlanUpgrade(plan)}
                        >
                          Falar no WhatsApp
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Matriz Comparativa dos 2 Planos */}
            <div className="plans-comparison-card">
              <div className="plans-comparison-header">
                <h3>Comparativo Completo: Básico vs Completo</h3>
                <p>Sem módulos travados — a diferença está no limite diário de pedidos, usuários e acesso aos aplicativos Android nativos.</p>
              </div>
              <div className="table-container" style={{ boxShadow: 'none', borderRadius: 0 }}>
                <table className="plans-compare-table">
                  <thead>
                    <tr>
                      <th>Recurso / Capacidade</th>
                      {GESTE_PLANS.map(p => (
                        <th key={p.id} style={{ textAlign: 'center' }}>
                          <div style={{ fontWeight: 700, color: p.id === currentPlanObj.id ? '#FF921C' : '#0f172a' }}>
                            {p.name.replace('GESTE ', '')}
                          </div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'none' }}>
                            R$ {p.monthlyPrice.toLocaleString('pt-BR')}/mês
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {PLAN_COMPARISON_ROWS.map((row, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 500, color: '#1e293b' }}>{row.label}</td>
                        <td style={{ textAlign: 'center', fontWeight: 700, color: row.basicVal === '—' ? '#94a3b8' : (row.basicVal.includes('30') ? '#c2410c' : '#16a34a') }}>
                          {row.basicVal}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#15803d' }}>
                          {row.fullVal}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tela de Bloqueio de Upgrade quando o módulo exige um pacote superior */}
        {isTabLocked(activeTab) && (() => {
          const reqPlan = getRequiredPlanForTab(activeTab);
          return (
            <div className="plan-lock-gate">
              <div className="plan-lock-icon-wrap">
                <IconLock size={28} />
              </div>
              <span className="plan-lock-pill">Disponível a partir do {reqPlan.name}</span>
              <h2>Desbloqueie o módulo {activeTabInfo.title}</h2>
              <p>
                Sua empresa está atualmente no pacote <strong>{currentPlanObj.name}</strong>. Faça o upgrade para o <strong>{reqPlan.name}</strong> e libere este módulo e muito mais na hora:
              </p>
              <ul className="plan-lock-features">
                {reqPlan.features.map((f, i) => (
                  <li key={i}>
                    <span className="plan-check-icon"><IconCheck size={13} /></span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <div className="plan-lock-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={isPayingPlan}
                  onClick={() => handlePayAndActivatePlan(reqPlan, planBillingView)}
                >
                  <IconSparkles size={16} /> {isPayingPlan ? 'Abrindo pagamento...' : `Pagar e Liberar ${reqPlan.name}`}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setActiveTab('planos')}
                >
                  Comparar todos os 5 pacotes
                </button>
              </div>
            </div>
          );
        })()}

        {activeTab === 'perfil' && (
          <div className="profile-page-grid">
            <div className="profile-summary-card">
              <div className="profile-avatar-block">
                <div className="profile-large-avatar">
                  {profileImage ? (
                    <img src={profileImage} alt="Perfil" />
                  ) : (
                    (currentUser.name || 'G').charAt(0).toUpperCase()
                  )}
                </div>
                <button
                  type="button"
                  className="btn-secondary profile-photo-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <IconCamera size={15} /> Alterar foto
                </button>
              </div>

              <div className="profile-identity">
                <h3>{currentUser.name}</h3>
                <span className="profile-role-pill">{currentUser.role || 'Vendedor'}</span>
                <p className="profile-email-text">{currentUser.email}</p>
              </div>

              <div className="profile-company-meta">
                <div>
                  <span className="profile-meta-label">Empresa</span>
                  <span className="profile-meta-value">{currentUser.company || 'Não informada'}</span>
                </div>
                <div>
                  <span className="profile-meta-label">CNPJ</span>
                  <span className="profile-meta-value">{currentUser.companyCnpj || currentUser.cnpj || '—'}</span>
                </div>
              </div>

              <div className="profile-quick-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={async () => {
                    if (!currentUser.email) return;
                    try {
                      auth.languageCode = 'pt-BR';
                      await sendPasswordResetEmail(auth, currentUser.email);
                      setProfileFeedback({ type: 'success', text: `Link de redefinição de senha enviado para ${currentUser.email}.` });
                    } catch (err) {
                      setProfileFeedback({ type: 'error', text: 'Não foi possível enviar o e-mail de redefinição.' });
                    }
                  }}
                >
                  Enviar e-mail de nova senha
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.68rem 1rem' }}
                  onClick={handleLogout}
                >
                  <IconLogOut size={16} /> Sair da conta
                </button>
              </div>
            </div>

            <div className="profile-form-card">
              <div className="profile-form-header">
                <h2>Editar Dados da Conta</h2>
                <p>Mantenha seu nome, cargo e dados da empresa atualizados no GESTE.</p>
              </div>

              {profileFeedback && (
                <div className={`auth-feedback-box ${profileFeedback.type}`} style={{ marginBottom: '1rem' }}>
                  {profileFeedback.text}
                </div>
              )}

              <div className="profile-form-grid">
                <div className="form-group">
                  <label>E-mail de Acesso</label>
                  <input
                    type="email"
                    value={currentUser.email || ''}
                    disabled
                    style={{ backgroundColor: '#f1f5f9', color: '#64748b', cursor: 'not-allowed' }}
                  />
                </div>

                <div className="form-group">
                  <label>Seu Nome Completo</label>
                  <input
                    type="text"
                    value={tempProfile.name}
                    onChange={(e) => setTempProfile({ ...tempProfile, name: e.target.value })}
                    placeholder="Seu nome"
                  />
                </div>

                <div className="form-group">
                  <label>Função / Cargo</label>
                  <input
                    type="text"
                    value={currentUser.role || 'Vendedor'}
                    disabled
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', fontWeight: 700, cursor: 'not-allowed' }}
                  />
                  <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '3px', display: 'block' }}>
                    {isAdmin
                      ? 'Gerencie cargos (Vendedor, Subadministrador e Administrador) em Sistema → Equipe.'
                      : 'Somente o Administrador da empresa pode alterar cargos.'}
                  </span>
                </div>

                {isManager && (() => {
                  const slug = effectiveCompanySlug || 'minha-loja';
                  const storeUrl = `https://${slug}.geste.app.br`;
                  const teamUrl = `https://adm.geste.app.br/?empresa=${slug}`;
                  return (
                    <div className="form-group" style={{ gridColumn: '1 / -1', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#c2410c', marginBottom: '0.45rem' }}>
                        Link Exclusivo da Sua Loja e Equipe
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.82rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span translate="no" className="notranslate"><strong>Loja (Clientes / Instagram):</strong> <span style={{ color: '#c2410c', fontWeight: 700 }}>{storeUrl}</span></span>
                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <button type="button" className="btn-primary" style={{ padding: '0.32rem 0.7rem', fontSize: '0.74rem', borderRadius: '8px' }} onClick={() => handleCopyExclusiveLink(storeUrl, 'Link da Loja')}>Copiar</button>
                            <button type="button" className="btn-secondary" style={{ padding: '0.32rem 0.65rem', fontSize: '0.74rem', borderRadius: '8px', background: '#fff' }} onClick={() => window.open(storeUrl, '_blank')}>Abrir</button>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span translate="no" className="notranslate"><strong>Equipe (Vendedores):</strong> <span style={{ color: '#0f172a', fontWeight: 700 }}>{teamUrl}</span></span>
                          <button type="button" className="btn-secondary" style={{ padding: '0.32rem 0.7rem', fontSize: '0.74rem', borderRadius: '8px', background: '#fff' }} onClick={() => handleCopyExclusiveLink(teamUrl, 'Link da Equipe')}>Copiar</button>
                        </div>
                      </div>
                      {copiedLinkMsg && <div style={{ marginTop: '0.45rem', fontSize: '0.76rem', fontWeight: 700, color: '#15803d' }}>{copiedLinkMsg}</div>}
                    </div>
                  );
                })()}

                <div className="form-group">
                  <label>Nome da Empresa (Loja)</label>
                  <input
                    type="text"
                    value={tempProfile.company}
                    onChange={(e) => setTempProfile({ ...tempProfile, company: e.target.value })}
                    placeholder="Nome da empresa"
                  />
                </div>

                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label>CNPJ da Empresa</label>
                  <input
                    type="text"
                    placeholder="00.000.000/0000-00"
                    value={tempProfile.companyCnpj}
                    maxLength={18}
                    onChange={(e) => {
                      let v = e.target.value.replace(/\D/g, '');
                      if (v.length > 14) v = v.slice(0, 14);
                      v = v.replace(/^(\d{2})(\d)/, '$1.$2');
                      v = v.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
                      v = v.replace(/\.(\d{3})(\d)/, '.$1/$2');
                      v = v.replace(/(\d{4})(\d)/, '$1-$2');
                      setTempProfile({ ...tempProfile, companyCnpj: v });
                    }}
                  />
                </div>
              </div>

              <div className="profile-form-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={syncTempProfileFromUser}
                >
                  Descartar alterações
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={isSavingProfile}
                  onClick={() => handleSaveProfile(false)}
                >
                  {isSavingProfile ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'hub' && (
          <div className="mobile-hub-screen">
            {/* Cartão de Perfil e Dados Pessoais */}
            <div className="mobile-hub-profile-card">
              <div className="mobile-hub-profile-top">
                <button
                  type="button"
                  className="mobile-hub-avatar"
                  onClick={() => fileInputRef.current?.click()}
                  title="Alterar foto de perfil"
                >
                  {profileImage ? (
                    <img src={profileImage} alt="Perfil" />
                  ) : (
                    (currentUser.name || 'G').charAt(0).toUpperCase()
                  )}
                </button>
                <div className="mobile-hub-profile-meta">
                  <div className="mobile-hub-name">{currentUser.name}</div>
                  <span className="mobile-hub-role-badge">{currentUser.role || 'Vendedor'}</span>
                  <div className="mobile-hub-email">{currentUser.email}</div>
                </div>
              </div>

              <div className="mobile-hub-company-box">
                <div>
                  <div className="mobile-hub-company-label">Empresa</div>
                  <div className="mobile-hub-company-value">{currentUser.company || 'Não informada'}</div>
                </div>
                <div>
                  <div className="mobile-hub-company-label">CNPJ</div>
                  <div className="mobile-hub-company-value">{currentUser.companyCnpj || currentUser.cnpj || '—'}</div>
                </div>
              </div>

              <button
                type="button"
                className="btn-primary mobile-hub-edit-btn"
                onClick={handleOpenProfileModal}
              >
                <IconSettings size={16} /> Editar Dados Pessoais
              </button>
            </div>

            {/* Módulos adicionais de Gestão */}
            <div className="mobile-hub-section-title">Mais Módulos</div>
            <div className="mobile-hub-grid">
              {[
                { id: 'relatorios', title: 'Relatórios', sub: 'Curva ABC e giro', Icon: IconTrendingUp },
                { id: 'compras', title: 'Compras', sub: 'Fornecedores', Icon: IconShoppingBag },
                { id: 'pedidos', title: 'Pedidos', sub: 'Vitrine online', Icon: IconClipboardList, hasBadge: hasUnreadAdmin },
                { id: 'suporte', title: 'Suporte e Falhas', sub: 'Chamados e erros', Icon: IconMessageCircle, hasBadge: totalOpenSupportAndIncidents > 0 },
                { id: 'sistema', title: 'Sistema', sub: 'Busca e registros', Icon: IconSettings },
              ].map(({ id, title, sub, Icon, hasBadge }) => (
                <button
                  key={id}
                  type="button"
                  className="mobile-hub-tile"
                  onClick={() => {
                    setActiveTab(id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <div className="mobile-hub-tile-icon">
                    <Icon size={22} />
                    {hasBadge && <span className="mobile-hub-tile-dot" />}
                  </div>
                  <div className="mobile-hub-tile-title">{title}</div>
                  <div className="mobile-hub-tile-sub">{sub}</div>
                </button>
              ))}
            </div>

            {/* Ações da Conta */}
            <div className="mobile-hub-section-title">Conta e Preferências</div>
            <div className="mobile-hub-actions-list">
              <button
                type="button"
                className="mobile-hub-action-row"
                onClick={() => setShowNotifications(true)}
              >
                <IconBell size={19} />
                <span>Alertas de Estoque</span>
                {totalAdminBellCount > 0 && (
                  <span className="mobile-hub-count-pill">{totalAdminBellCount}</span>
                )}
              </button>

              {!insideApp && (
                <a
                  href="/GESTE-Gestao.apk"
                  download="GESTE-Gestao.apk"
                  className="mobile-hub-action-row accent"
                  onClick={() => {
                    try { localStorage.setItem('geste_gestao_app_banner_hidden', 'downloaded'); } catch {}
                  }}
                >
                  <IconSmartphone size={19} />
                  <span>Baixar App Android (.APK)</span>
                </a>
              )}

              <button
                type="button"
                className="mobile-hub-action-row danger"
                onClick={handleLogout}
              >
                <IconLogOut size={19} />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'pedidos' && !isTabLocked('pedidos') && (
          <>
            <div className="toolbar glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem', borderRadius: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <h2 style={{ margin: 0, color: 'var(--text-primary)' }}>Pedidos Solicitados (Vitrine)</h2>
              {dailyOrdersLimit && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', background: todayOrdersCount >= dailyOrdersLimit ? '#fef2f2' : '#fff7ed', border: `1px solid ${todayOrdersCount >= dailyOrdersLimit ? '#fecaca' : '#fed7aa'}`, padding: '0.45rem 0.85rem', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 700, color: todayOrdersCount >= dailyOrdersLimit ? '#b91c1c' : '#c2410c' }}>
                  <span>Plano Básico: {todayOrdersCount} / {dailyOrdersLimit} pedidos hoje</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('planos')}
                    style={{ background: '#c2410c', color: '#fff', border: 'none', borderRadius: '999px', padding: '0.2rem 0.6rem', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Liberar Ilimitado
                  </button>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              <div>
                <h3 style={{ color: 'var(--text-secondary)', marginBottom: '1rem', marginTop: 0 }}>Em Andamento (Sem Atendimento)</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
                  {deals.filter(d => d.source === 'vitrine' && d.shippingStatus !== 'Entregue').length === 0 ? (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', background: '#f8f9fa', borderRadius: '8px' }}>Nenhum pedido em andamento.</div>
                  ) : (
                    deals.filter(d => d.source === 'vitrine' && d.shippingStatus !== 'Entregue').sort((a,b) => new Date(b.date) - new Date(a.date)).map(deal => (
                      <div key={deal.id} className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', borderLeft: '4px solid var(--warning)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                          <span style={{ fontSize: '0.8rem', color: '#666' }}>{new Date(deal.date).toLocaleString()}</span>
                          <span style={{ fontSize: '0.8rem', fontWeight: 'bold', background: '#eee', padding: '2px 8px', borderRadius: '10px' }}>Protocolo #{deal.id.slice(-6)}</span>
                        </div>
                        <h3 style={{ margin: '0 0 0.5rem 0' }}>{deal.client}</h3>
                        <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--primary-color)', marginBottom: '1rem' }}>R$ {deal.value.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                        
                        <div style={{ marginBottom: '1rem' }}>
                          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '0.25rem' }}>Status: {deal.status}</div>
                          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '0.25rem' }}>Prazo de Entrega: {deal.maxDeliveryDays || 3} dias úteis</div>
                          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '0.25rem' }}>Status de Entrega: {deal.shippingStatus || 'Aguardando'}</div>
                          <div style={{ fontSize: '0.85rem', color: '#666' }}>Vendedor Atribuído: {deal.salesperson || 'Nenhum'}</div>
                          {deal.products && deal.products.length > 0 && (
                            <div style={{ fontSize: '0.85rem', color: '#666', marginTop: '0.5rem', background: '#f5f5f5', padding: '0.5rem', borderRadius: '4px' }}>
                              <strong style={{ color: '#333' }}>Itens:</strong> {deal.products.map(p => `${p.quantity}x ${p.name}`).join(', ')}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button className="btn-primary" style={{ flex: 1, position: 'relative' }} onClick={() => { setInternalChat({ dealId: deal.id, msg: '' }); updateDoc(doc(db, 'deals', deal.id), { chatViewedByAdmin: true }).catch(console.error); }}>
                            Abrir Atendimento (Chat)
                            {deal.messages && deal.messages.length > 0 && deal.messages[deal.messages.length - 1].role === 'client' && !deal.chatViewedByAdmin && (
                              <span style={{ position: 'absolute', top: '-5px', right: '-5px', width: '12px', height: '12px', background: 'var(--danger)', borderRadius: '50%', border: '2px solid white' }}></span>
                            )}
                          </button>
                          <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setTrackingModal({ dealId: deal.id, msg: '' })}>
                            Atualizar Rastreio
                          </button>
                          {deal.status !== 'Perdido' && deal.shippingStatus !== 'Cancelado' && (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={isCancellingDealId === deal.id}
                              style={{ width: '100%', color: '#dc2626', borderColor: '#fecaca', background: '#fef2f2', fontWeight: 700 }}
                              onClick={() => handleApproveOrderCancellation(deal.id, null)}
                            >
                              {isCancellingDealId === deal.id
                                ? 'Processando...'
                                : 'Analisar / Cancelar Pedido'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>Pedidos Finalizados (Entregues)</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
                  {deals.filter(d => d.source === 'vitrine' && d.shippingStatus === 'Entregue').length === 0 ? (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', background: '#f8f9fa', borderRadius: '8px' }}>Nenhum pedido finalizado.</div>
                  ) : (
                    deals.filter(d => d.source === 'vitrine' && d.shippingStatus === 'Entregue').sort((a,b) => new Date(b.date) - new Date(a.date)).map(deal => (
                      <div key={deal.id} className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', borderLeft: '4px solid var(--success)', opacity: 0.85 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                          <span style={{ fontSize: '0.8rem', color: '#666' }}>{new Date(deal.date).toLocaleString()}</span>
                          <span style={{ fontSize: '0.8rem', fontWeight: 'bold', background: '#eee', padding: '2px 8px', borderRadius: '10px' }}>Protocolo #{deal.id.slice(-6)}</span>
                        </div>
                        <h3 style={{ margin: '0 0 0.5rem 0' }}>{deal.client}</h3>
                        <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--success)', marginBottom: '1rem' }}>R$ {deal.value.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                        
                        <div style={{ marginBottom: '1rem' }}>
                          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '0.25rem' }}>Status: {deal.status}</div>
                          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '0.25rem' }}>Prazo de Entrega: {deal.maxDeliveryDays || 3} dias úteis</div>
                          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '0.25rem' }}>Status de Entrega: {deal.shippingStatus || 'Entregue'}</div>
                          <div style={{ fontSize: '0.85rem', color: '#666' }}>Vendedor Atribuído: {deal.salesperson || 'Nenhum'}</div>
                          {deal.products && deal.products.length > 0 && (
                            <div style={{ fontSize: '0.85rem', color: '#666', marginTop: '0.5rem', background: '#f5f5f5', padding: '0.5rem', borderRadius: '4px' }}>
                              <strong style={{ color: '#333' }}>Itens:</strong> {deal.products.map(p => `${p.quantity}x ${p.name}`).join(', ')}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button className="btn-secondary" style={{ flex: 1, position: 'relative' }} onClick={() => { setInternalChat({ dealId: deal.id, msg: '' }); updateDoc(doc(db, 'deals', deal.id), { chatViewedByAdmin: true }).catch(console.error); }}>
                            Ver Atendimento (Chat)
                            {deal.messages && deal.messages.length > 0 && deal.messages[deal.messages.length - 1].role === 'client' && !deal.chatViewedByAdmin && (
                              <span style={{ position: 'absolute', top: '-5px', right: '-5px', width: '12px', height: '12px', background: 'var(--danger)', borderRadius: '50%', border: '2px solid white' }}></span>
                            )}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'servicos' && (() => {
          const q = serviceOrderSearch.trim().toLowerCase();
          const availableServiceMonths = Array.from(new Set(
            serviceOrders
              .map(os => String(os.scheduledDate || os.createdAt || '').slice(0, 7))
              .filter(m => /^\d{4}-\d{2}$/.test(m))
          )).sort((a, b) => b.localeCompare(a));

          const formatMonthLabel = (ym) => {
            const [yr, mo] = ym.split('-');
            const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
            return `${names[Math.max(0, Number(mo) - 1)] || mo}/${yr}`;
          };

          const filteredOs = serviceOrders.filter(os => {
            if (serviceOrderStatusFilter !== 'TODAS' && (os.status || 'Agendada') !== serviceOrderStatusFilter) return false;
            if (serviceOrderOriginFilter !== 'TODAS' && (os.origin || 'Presencial') !== serviceOrderOriginFilter) return false;
            const osDateStr = String(os.scheduledDate || os.createdAt || '').slice(0, 10);
            if (serviceOrderMonthFilter !== 'TODOS' && !osDateStr.startsWith(serviceOrderMonthFilter)) return false;
            if (serviceOrderDateStart && osDateStr && osDateStr < serviceOrderDateStart) return false;
            if (serviceOrderDateEnd && osDateStr && osDateStr > serviceOrderDateEnd) return false;
            if (!q) return true;
            return (
              String(os.osNumber || '').toLowerCase().includes(q) ||
              String(os.queueTicket || '').toLowerCase().includes(q) ||
              String(os.unitName || '').toLowerCase().includes(q) ||
              String(os.customerName || '').toLowerCase().includes(q) ||
              String(os.customerPhone || '').toLowerCase().includes(q) ||
              String(os.productName || '').toLowerCase().includes(q) ||
              String(os.serviceName || '').toLowerCase().includes(q)
            );
          });

          const countAgendadas = filteredOs.filter(o => o.status === 'Agendada').length;
          const countExecucao = filteredOs.filter(o => o.status === 'Em Execução').length;
          const countConcluidas = filteredOs.filter(o => o.status === 'Concluída').length;
          const totalAReceber = filteredOs
            .filter(o => o.status !== 'Cancelada' && o.paymentStatus !== 'Pago')
            .reduce((sum, o) => sum + Number(o.totalValue || 0), 0);

          const getStatusStyle = (st) => {
            if (st === 'Concluída') return { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' };
            if (st === 'Em Execução') return { bg: '#dbeafe', color: '#1d4ed8', border: '#bfdbfe' };
            if (st === 'Cancelada') return { bg: '#fee2e2', color: '#b91c1c', border: '#fecaca' };
            return { bg: '#fef3c7', color: '#92400e', border: '#fde68a' };
          };

          const companyUnits = Array.isArray(tenantCompanyRecord?.serviceUnits) ? tenantCompanyRecord.serviceUnits : [];
          const companyServiceTypes = Array.isArray(tenantCompanyRecord?.serviceTypes) ? tenantCompanyRecord.serviceTypes : [];
          const companyTimeSlots = Array.isArray(tenantCompanyRecord?.serviceTimeSlots) && tenantCompanyRecord.serviceTimeSlots.length > 0
            ? tenantCompanyRecord.serviceTimeSlots
            : DEFAULT_SERVICE_SLOTS;

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="toolbar glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h2 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '1.3rem' }}>Serviços, Agendamentos e Ordens de Serviço</h2>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Gerencie agendamentos da loja online (com senha e horário único), cadastre unidades/tipos de serviço e registre o que foi feito em cada atendimento.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowServiceSettingsPanel(prev => !prev)}
                    style={{ padding: '0.68rem 1.05rem', borderRadius: '10px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <IconSliders size={15} /> {showServiceSettingsPanel ? 'Fechar Cadastros' : 'Unidades, Serviços e Horários'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      setNewServiceOrder({
                        ...EMPTY_SERVICE_ORDER,
                        technician: currentUser?.name || '',
                        unitName: companyUnits[0]?.name || '',
                      });
                      setIsNewServiceOrderModalOpen(true);
                    }}
                    style={{ padding: '0.7rem 1.25rem', borderRadius: '10px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                  >
                    <IconWrench size={16} /> + Nova OS Presencial
                  </button>
                </div>
              </div>

              {/* Painel Configurável (Liberado para Administrador e Vendedor): Unidades, Tipos de Serviço e Horários */}
              {showServiceSettingsPanel && (
                <div className="glass-panel" style={{ padding: '1.35rem', borderRadius: '16px', border: '1px solid #fed7aa', background: '#fffaf5', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a', fontWeight: 800 }}>
                        Configuração do Portal de Serviços (Unidades, Tipos de Serviço e Horários)
                      </h3>
                      <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                        Disponível para Administradores e Vendedores. Tudo o que for cadastrado aqui aparece automaticamente para o cliente escolher ao agendar na loja.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
                    {/* 1. Unidades de Atendimento */}
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>1. Unidades da Empresa ({companyUnits.length})</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Ex: Matriz Centro, Filial Zona Leste, Oficina 02...</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <input
                          type="text"
                          placeholder="Nome da unidade (Ex: Unidade Centro)"
                          value={newUnitDraft.name}
                          onChange={e => setNewUnitDraft(prev => ({ ...prev, name: e.target.value }))}
                          style={{ padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                        />
                        <input
                          type="text"
                          placeholder="Endereço completo da unidade (opcional)"
                          value={newUnitDraft.address}
                          onChange={e => setNewUnitDraft(prev => ({ ...prev, address: e.target.value }))}
                          style={{ padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                        />
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isSavingServiceSettings || !newUnitDraft.name.trim()}
                          onClick={async () => {
                            const name = newUnitDraft.name.trim();
                            if (!name) return;
                            const nextUnits = [...companyUnits, { id: `u_${Date.now()}`, name, address: newUnitDraft.address.trim() }];
                            await saveCompanyServiceSettings({ serviceUnits: nextUnits });
                            setNewUnitDraft({ name: '', address: '' });
                          }}
                          style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', borderRadius: '8px' }}
                        >
                          + Cadastrar Unidade
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.25rem' }}>
                        {companyUnits.length === 0 ? (
                          <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Nenhuma unidade cadastrada ainda.</div>
                        ) : companyUnits.map((u, idx) => (
                          <div key={u.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.45rem 0.65rem', fontSize: '0.78rem' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{u.name}</div>
                              {u.address && <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{u.address}</div>}
                            </div>
                            <button
                              type="button"
                              disabled={isSavingServiceSettings}
                              onClick={() => saveCompanyServiceSettings({ serviceUnits: companyUnits.filter((_, i) => i !== idx) })}
                              style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 800, cursor: 'pointer', fontSize: '0.78rem' }}
                            >
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 2. Tipos de Serviço Ofertados */}
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>2. Tipos de Serviço Ofertados ({companyServiceTypes.length})</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>O cliente escolhe na lista &ldquo;Qual serviço você precisa?&rdquo;.</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <input
                          type="text"
                          placeholder="Nome do serviço (Ex: Instalação, Revisão, Troca de Tela)"
                          value={newServiceTypeDraft.name}
                          onChange={e => setNewServiceTypeDraft(prev => ({ ...prev, name: e.target.value }))}
                          style={{ padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Valor R$ (opcional)"
                            value={newServiceTypeDraft.price}
                            onChange={e => setNewServiceTypeDraft(prev => ({ ...prev, price: e.target.value }))}
                            style={{ padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                          />
                          <input
                            type="text"
                            placeholder="Duração (Ex: 1h)"
                            value={newServiceTypeDraft.duration}
                            onChange={e => setNewServiceTypeDraft(prev => ({ ...prev, duration: e.target.value }))}
                            style={{ padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                          />
                        </div>
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isSavingServiceSettings || !newServiceTypeDraft.name.trim()}
                          onClick={async () => {
                            const name = newServiceTypeDraft.name.trim();
                            if (!name) return;
                            const nextTypes = [
                              ...companyServiceTypes,
                              {
                                id: `st_${Date.now()}`,
                                name,
                                price: Number(newServiceTypeDraft.price || 0),
                                duration: newServiceTypeDraft.duration.trim(),
                              },
                            ];
                            await saveCompanyServiceSettings({ serviceTypes: nextTypes });
                            setNewServiceTypeDraft({ name: '', price: '', duration: '' });
                          }}
                          style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', borderRadius: '8px' }}
                        >
                          + Cadastrar Tipo de Serviço
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.25rem' }}>
                        {companyServiceTypes.length === 0 ? (
                          <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Nenhum tipo de serviço cadastrado ainda.</div>
                        ) : companyServiceTypes.map((st, idx) => (
                          <div key={st.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.45rem 0.65rem', fontSize: '0.78rem' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{st.name}</div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                {Number(st.price || 0) > 0 ? `R$ ${Number(st.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'Sob consulta'}
                                {st.duration ? ` · ${st.duration}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isSavingServiceSettings}
                              onClick={() => saveCompanyServiceSettings({ serviceTypes: companyServiceTypes.filter((_, i) => i !== idx) })}
                              style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 800, cursor: 'pointer', fontSize: '0.78rem' }}
                            >
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 3. Horários Disponíveis na Agenda */}
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>3. Horários Disponíveis ({companyTimeSlots.length})</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        Quando um cliente agenda um horário, ele some automaticamente para os próximos clientes naquele dia e unidade.
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem' }}>
                        <input
                          type="time"
                          value={newTimeSlotDraft}
                          onChange={e => setNewTimeSlotDraft(e.target.value)}
                          style={{ flex: 1, padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                        />
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isSavingServiceSettings || !newTimeSlotDraft}
                          onClick={async () => {
                            const slot = newTimeSlotDraft.trim();
                            if (!slot || companyTimeSlots.includes(slot)) return;
                            const nextSlots = [...companyTimeSlots, slot].sort();
                            await saveCompanyServiceSettings({ serviceTimeSlots: nextSlots });
                            setNewTimeSlotDraft('');
                          }}
                          style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', borderRadius: '8px' }}
                        >
                          + Horário
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.25rem' }}>
                        {companyTimeSlots.map((slot) => (
                          <span key={slot} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: '999px', padding: '0.28rem 0.65rem', fontSize: '0.78rem', fontWeight: 700 }}>
                            {slot}
                            <button
                              type="button"
                              disabled={isSavingServiceSettings}
                              onClick={() => saveCompanyServiceSettings({ serviceTimeSlots: companyTimeSlots.filter(s => s !== slot) })}
                              style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 900, cursor: 'pointer', padding: 0, lineHeight: 1 }}
                              title="Remover horário"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* KPIs das Ordens de Serviço */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.9rem' }}>
                <div className="glass-panel" style={{ padding: '1rem 1.2rem', borderRadius: '14px', borderLeft: '4px solid #f59e0b' }}>
                  <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 700 }}>Agendadas / Abertas</div>
                  <div style={{ fontSize: '1.55rem', fontWeight: 900, color: '#0f172a', marginTop: '0.2rem' }}>{countAgendadas}</div>
                </div>
                <div className="glass-panel" style={{ padding: '1rem 1.2rem', borderRadius: '14px', borderLeft: '4px solid #2563eb' }}>
                  <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 700 }}>Em Execução</div>
                  <div style={{ fontSize: '1.55rem', fontWeight: 900, color: '#1d4ed8', marginTop: '0.2rem' }}>{countExecucao}</div>
                </div>
                <div className="glass-panel" style={{ padding: '1rem 1.2rem', borderRadius: '14px', borderLeft: '4px solid #16a34a' }}>
                  <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 700 }}>Concluídas</div>
                  <div style={{ fontSize: '1.55rem', fontWeight: 900, color: '#15803d', marginTop: '0.2rem' }}>{countConcluidas}</div>
                </div>
                <div className="glass-panel" style={{ padding: '1rem 1.2rem', borderRadius: '14px', borderLeft: '4px solid #f97316' }}>
                  <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 700 }}>A Receber na Hora</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#c2410c', marginTop: '0.2rem' }}>
                    R$ {totalAReceber.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              {/* Busca e Filtros (incluindo filtro por Mês e Período ao longo do ano) */}
              <div className="glass-panel" style={{ padding: '1rem 1.25rem', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Buscar por nº da OS, senha, cliente, unidade, produto ou serviço..."
                    value={serviceOrderSearch}
                    onChange={e => setServiceOrderSearch(e.target.value)}
                    style={{ flex: '1 1 240px', padding: '0.6rem 0.9rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.86rem' }}
                  />
                  <select
                    value={serviceOrderMonthFilter}
                    onChange={e => setServiceOrderMonthFilter(e.target.value)}
                    style={{ padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}
                    title="Filtrar por Mês"
                  >
                    <option value="TODOS">Todos os Meses ({serviceOrders.length})</option>
                    {availableServiceMonths.map(ym => (
                      <option key={ym} value={ym}>{formatMonthLabel(ym)}</option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <input
                      type="date"
                      value={serviceOrderDateStart}
                      onChange={e => setServiceOrderDateStart(e.target.value)}
                      title="Data inicial do período"
                      style={{ padding: '0.52rem 0.65rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    />
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>até</span>
                    <input
                      type="date"
                      value={serviceOrderDateEnd}
                      onChange={e => setServiceOrderDateEnd(e.target.value)}
                      title="Data final do período"
                      style={{ padding: '0.52rem 0.65rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    />
                    {(serviceOrderMonthFilter !== 'TODOS' || serviceOrderDateStart || serviceOrderDateEnd) && (
                      <button
                        type="button"
                        onClick={() => { setServiceOrderMonthFilter('TODOS'); setServiceOrderDateStart(''); setServiceOrderDateEnd(''); }}
                        style={{ padding: '0.45rem 0.7rem', borderRadius: '8px', border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Limpar Período
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {['TODAS', 'Agendada', 'Em Execução', 'Concluída', 'Cancelada'].map(st => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setServiceOrderStatusFilter(st)}
                        style={{
                          padding: '0.4rem 0.75rem',
                          borderRadius: '999px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: serviceOrderStatusFilter === st ? '1px solid #f97316' : '1px solid #cbd5e1',
                          background: serviceOrderStatusFilter === st ? '#fff7ed' : '#ffffff',
                          color: serviceOrderStatusFilter === st ? '#c2410c' : '#475569'
                        }}
                      >
                        {st === 'TODAS' ? 'Todos Status' : st}
                      </button>
                    ))}
                    {['TODAS', 'Loja Online', 'Presencial'].map(orig => (
                      <button
                        key={`orig-${orig}`}
                        type="button"
                        onClick={() => setServiceOrderOriginFilter(orig)}
                        style={{
                          padding: '0.4rem 0.75rem',
                          borderRadius: '999px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: serviceOrderOriginFilter === orig ? '1px solid #2563eb' : '1px solid #cbd5e1',
                          background: serviceOrderOriginFilter === orig ? '#eff6ff' : '#ffffff',
                          color: serviceOrderOriginFilter === orig ? '#1d4ed8' : '#475569'
                        }}
                      >
                        {orig === 'TODAS' ? 'Todas Origens' : orig}
                      </button>
                    ))}
                  </div>
                  <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                    Exibindo <strong>{filteredOs.length}</strong> de {serviceOrders.length} atendimentos
                  </span>
                </div>
              </div>

              {/* Lista de Ordens de Serviço */}
              {filteredOs.length === 0 ? (
                <div className="glass-panel" style={{ padding: '2.75rem 1.5rem', borderRadius: '16px', textAlign: 'center', color: '#64748b' }}>
                  <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a', marginBottom: '0.35rem' }}>
                    Nenhuma Ordem de Serviço encontrada
                  </div>
                  <div style={{ fontSize: '0.84rem', marginBottom: '1rem' }}>
                    Agendamentos feitos na loja virtual aparecem aqui automaticamente, ou clique abaixo para abrir uma OS presencial.
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      setNewServiceOrder({ ...EMPTY_SERVICE_ORDER, technician: currentUser?.name || '', unitName: companyUnits[0]?.name || '' });
                      setIsNewServiceOrderModalOpen(true);
                    }}
                  >
                    + Abrir Primeira OS Presencial
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1rem' }}>
                  {filteredOs.map(os => {
                    const stStyle = getStatusStyle(os.status || 'Agendada');
                    const phoneDigits = String(os.customerPhone || '').replace(/\D/g, '');
                    const schedLabel = os.scheduledDate
                      ? `${os.scheduledDate.split('-').reverse().join('/')}${os.scheduledTime ? ` às ${os.scheduledTime}` : ''}`
                      : (os.scheduledTime || 'A combinar');
                    const isPaid = os.paymentStatus === 'Pago';
                    return (
                      <div key={os.id} className="glass-panel" style={{ padding: '1.25rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '0.75rem', borderTop: `4px solid ${stStyle.color}` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a' }}>{os.osNumber || `OS-${String(os.id).slice(-6)}`}</span>
                            {os.queueTicket && (
                              <span style={{ fontSize: '0.72rem', fontWeight: 900, padding: '0.16rem 0.52rem', borderRadius: '999px', background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' }}>
                                Senha {os.queueTicket}
                              </span>
                            )}
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.16rem 0.5rem', borderRadius: '999px', background: os.origin === 'Loja Online' ? '#eff6ff' : '#f3e8ff', color: os.origin === 'Loja Online' ? '#1d4ed8' : '#7e22ce' }}>
                              {os.origin || 'Presencial'}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '999px', background: stStyle.bg, color: stStyle.color, border: `1px solid ${stStyle.border}` }}>
                            {os.status || 'Agendada'}
                          </span>
                        </div>

                        <div style={{ background: '#f8fafc', borderRadius: '10px', padding: '0.75rem', border: '1px solid #e2e8f0' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>{os.customerName || 'Cliente'}</div>
                          <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '0.2rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                            {os.customerPhone && <span>Tel: <strong>{os.customerPhone}</strong></span>}
                            {os.customerEmail && <span>· {os.customerEmail}</span>}
                          </div>
                          {os.unitName && (
                            <div style={{ fontSize: '0.78rem', color: '#0f172a', marginTop: '0.25rem' }}>
                              Unidade: <strong>{os.unitName}</strong>
                            </div>
                          )}
                          {os.customerAddress && (
                            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.2rem' }}>Endereço: {os.customerAddress}</div>
                          )}
                        </div>

                        <div style={{ fontSize: '0.84rem', color: '#334155', lineHeight: 1.5 }}>
                          <div><strong>Serviço:</strong> {os.serviceName || 'Serviço Técnico'}</div>
                          {os.productName && <div><strong>Material / Produto:</strong> {os.productName}</div>}
                          <div><strong>Agendamento:</strong> <span style={{ color: '#c2410c', fontWeight: 700 }}>{schedLabel}</span></div>
                          {os.serviceDetails && (
                            <div style={{ marginTop: '0.35rem', fontSize: '0.78rem', color: '#475569', background: '#fff7ed', padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid #fed7aa' }}>
                              <strong>Observação:</strong> {os.serviceDetails}
                            </div>
                          )}
                          {os.serviceReport && (
                            <div style={{ marginTop: '0.35rem', fontSize: '0.78rem', color: '#166534', background: '#f0fdf4', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                              <strong>O que foi feito:</strong> {os.serviceReport}
                            </div>
                          )}
                          {Number(os.rating || 0) > 0 && (
                            <div style={{ marginTop: '0.35rem', fontSize: '0.78rem', color: '#92400e', background: '#fefce8', padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid #fde68a' }}>
                              <strong>Avaliação do cliente:</strong> {'★'.repeat(Number(os.rating))}{'☆'.repeat(5 - Number(os.rating))} ({os.rating}/5)
                              {os.ratingComment ? ` — "${os.ratingComment}"` : ''}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.55rem', borderTop: '1px solid #e2e8f0', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{os.paymentMethod || 'Pagamento na Hora'}</div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f172a' }}>
                              R$ {Number(os.totalValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                          </div>
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '0.22rem 0.6rem', borderRadius: '999px', background: isPaid ? '#dcfce7' : '#ffedd5', color: isPaid ? '#166534' : '#c2410c' }}>
                            {os.paymentStatus || 'A Receber na Hora'}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: 'auto' }}>
                          {os.status === 'Agendada' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateServiceOrderStatus(os, 'Em Execução')}
                              style={{ flex: 1, padding: '0.48rem 0.65rem', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#ffffff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Iniciar Execução
                            </button>
                          )}
                          {(os.status === 'Agendada' || os.status === 'Em Execução') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateServiceOrderStatus(os, 'Concluída', 'Pago')}
                              style={{ flex: 1, padding: '0.48rem 0.65rem', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#ffffff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Concluir e Receber
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setServiceReportModal({ os, reportText: os.serviceReport || '', saving: false })}
                            style={{ padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid #fed7aa', background: '#fff7ed', color: '#c2410c', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            {os.serviceReport ? 'Editar Relatório' : 'O que foi feito'}
                          </button>
                          <button
                            type="button"
                            onClick={() => exportServiceOrderPdf(os, currentUser?.company || 'GESTE', currentUser?.companyCnpj || '')}
                            style={{ padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            PDF OS
                          </button>
                          {phoneDigits.length >= 10 && (
                            <button
                              type="button"
                              onClick={() => {
                                const msg = encodeURIComponent(`Olá ${os.customerName}! Confirmando seu serviço ${os.osNumber}${os.queueTicket ? ` (Senha ${os.queueTicket})` : ''} - ${os.serviceName} na ${currentUser?.company || 'nossa loja'} para ${schedLabel}.`);
                                window.open(`https://wa.me/55${phoneDigits}?text=${msg}`, '_blank');
                              }}
                              style={{ padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid #86efac', background: '#f0fdf4', color: '#15803d', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              WhatsApp
                            </button>
                          )}
                          {os.status !== 'Cancelada' && os.status !== 'Concluída' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateServiceOrderStatus(os, 'Cancelada')}
                              style={{ padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Cancelar
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteServiceOrder(os.id)}
                              style={{ padding: '0.48rem 0.6rem', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#ffffff', color: '#64748b', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Excluir
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'suporte' && (() => {
          const openCancelCount = supportTickets.filter(t => t.category === 'Cancelamento / Reembolso' && t.status !== 'Resolvido').length;
          const resolvedTicketsCount = supportTickets.filter(t => t.status === 'Resolvido').length;
          const filteredTickets = supportTickets.filter(t => {
            if (supportFilterStatus === 'TODOS') return true;
            if (supportFilterStatus === 'CANCELAMENTOS') return t.category === 'Cancelamento / Reembolso';
            return (t.status || 'Aberto') === supportFilterStatus;
          });
          const filteredIncidents = systemIncidents.filter(inc => {
            if (incidentFilterStatus === 'TODOS') return true;
            return (inc.status || 'Novo') === incidentFilterStatus;
          });

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Cabeçalho e KPIs */}
              <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1rem' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-primary)' }}>Central de Suporte, Cancelamentos e Falhas</h2>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      Todas as dúvidas, pedidos de cancelamento e alertas de erros desta loja ficam organizados aqui para resolução rápida.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setSupportSubTab('chamados')}
                      style={{
                        padding: '0.55rem 1rem', borderRadius: '10px', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.84rem',
                        background: supportSubTab === 'chamados' ? '#f97316' : '#f1f5f9',
                        color: supportSubTab === 'chamados' ? '#ffffff' : '#334155',
                      }}
                    >
                      Chamados e Cancelamentos ({openSupportTicketsCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSupportSubTab('perguntas')}
                      style={{
                        padding: '0.55rem 1rem', borderRadius: '10px', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.84rem',
                        background: supportSubTab === 'perguntas' ? '#2563eb' : '#f1f5f9',
                        color: supportSubTab === 'perguntas' ? '#ffffff' : '#334155',
                      }}
                    >
                      Perguntas nos Anúncios ({pendingProductQuestionsCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSupportSubTab('falhas')}
                      style={{
                        padding: '0.55rem 1rem', borderRadius: '10px', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.84rem',
                        background: supportSubTab === 'falhas' ? '#dc2626' : '#f1f5f9',
                        color: supportSubTab === 'falhas' ? '#ffffff' : '#334155',
                      }}
                    >
                      Falhas e Erros ({openSystemIncidentsCount})
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.85rem' }}>
                  <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase' }}>Chamados Pendentes</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1e3a8a', marginTop: '0.2rem' }}>{openSupportTicketsCount}</div>
                  </div>
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#b91c1c', textTransform: 'uppercase' }}>Cancelamentos Abertos</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#7f1d1d', marginTop: '0.2rem' }}>{openCancelCount}</div>
                  </div>
                  <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#c2410c', textTransform: 'uppercase' }}>Falhas em Aberto</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#9a3412', marginTop: '0.2rem' }}>{openSystemIncidentsCount}</div>
                  </div>
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#15803d', textTransform: 'uppercase' }}>Chamados Resolvidos</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#14532d', marginTop: '0.2rem' }}>{resolvedTicketsCount}</div>
                  </div>
                </div>
              </div>

              {supportSubTab === 'chamados' ? (
                <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    {[
                      { id: 'TODOS', label: `Todos (${supportTickets.length})` },
                      { id: 'CANCELAMENTOS', label: `Cancelamentos (${supportTickets.filter(t => t.category === 'Cancelamento / Reembolso').length})` },
                      { id: 'Aberto', label: 'Abertos' },
                      { id: 'Em Análise', label: 'Em Análise' },
                      { id: 'Resolvido', label: 'Resolvidos' },
                    ].map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSupportFilterStatus(f.id)}
                        style={{
                          padding: '0.45rem 0.85rem', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer',
                          border: supportFilterStatus === f.id ? '1px solid #f97316' : '1px solid #cbd5e1',
                          background: supportFilterStatus === f.id ? '#fff7ed' : '#ffffff',
                          color: supportFilterStatus === f.id ? '#c2410c' : '#475569',
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {filteredTickets.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: '#64748b', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                      Nenhum chamado encontrado neste filtro. Quando um cliente enviar uma dúvida, problema ou pedido de cancelamento na loja online, ele aparecerá aqui em tempo real.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      {filteredTickets.map((tk) => {
                        const linkedDeal = tk.dealId ? deals.find(d => d.id === tk.dealId) : null;
                        const isCancelRequest = tk.category === 'Cancelamento / Reembolso';
                        const dealAlreadyCancelled = linkedDeal && (linkedDeal.status === 'Perdido' || linkedDeal.shippingStatus === 'Cancelado');
                        const stBg = tk.status === 'Resolvido' ? '#dcfce7' : tk.status === 'Em Análise' ? '#fef3c7' : '#dbeafe';
                        const stColor = tk.status === 'Resolvido' ? '#166534' : tk.status === 'Em Análise' ? '#92400e' : '#1d4ed8';
                        const replies = Array.isArray(tk.replies) ? tk.replies : [];

                        return (
                          <div key={tk.id} style={{ border: isCancelRequest && tk.status !== 'Resolvido' ? '1.5px solid #fca5a5' : '1px solid #e2e8f0', borderRadius: '14px', padding: '1.1rem', background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: '1rem', color: '#0f172a' }}>{tk.protocol || `#${tk.id.slice(-6)}`}</strong>
                                  <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: isCancelRequest ? '#fee2e2' : '#f1f5f9', color: isCancelRequest ? '#b91c1c' : '#334155' }}>
                                    {tk.category || 'Suporte'}
                                  </span>
                                  <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: stBg, color: stColor }}>
                                    {tk.status || 'Aberto'}
                                  </span>
                                </div>
                                <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.3rem' }}>
                                  <strong>{tk.customerName || 'Cliente'}</strong>
                                  {tk.customerEmail ? ` · ${tk.customerEmail}` : ''}
                                  {tk.customerPhone ? ` · ${tk.customerPhone}` : ''}
                                  {tk.createdAt ? ` · ${new Date(tk.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                                </div>
                              </div>

                              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                {tk.status !== 'Em Análise' && tk.status !== 'Resolvido' && (
                                  <button type="button" className="btn-secondary" style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem' }} onClick={() => handleUpdateSupportTicketStatus(tk, 'Em Análise')}>
                                    Marcar Em Análise
                                  </button>
                                )}
                                {tk.status !== 'Resolvido' ? (
                                  <button type="button" className="btn-secondary" style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem', color: '#15803d', borderColor: '#86efac' }} onClick={() => handleUpdateSupportTicketStatus(tk, 'Resolvido')}>
                                    Marcar Resolvido
                                  </button>
                                ) : (
                                  <button type="button" className="btn-secondary" style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem' }} onClick={() => handleUpdateSupportTicketStatus(tk, 'Aberto')}>
                                    Reabrir
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Pedido vinculado + Ação de Cancelamento com Estorno Automático MP */}
                            {tk.dealId && (
                              <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '0.75rem 0.9rem', marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
                                <div style={{ fontSize: '0.82rem', color: '#7c2d12' }}>
                                  <strong>Pedido #{String(tk.dealId).slice(-6)}</strong>
                                  {linkedDeal ? ` · R$ ${Number(linkedDeal.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} · ${linkedDeal.paymentMethod || 'Pagamento'} · Status: ${linkedDeal.status === 'Perdido' ? 'Cancelado' : (linkedDeal.shippingStatus || 'Ativo')}` : (tk.dealSummary ? ` · ${tk.dealSummary}` : '')}
                                  {(linkedDeal?.mpPaymentId || tk.dealMpPaymentId) && (
                                    <span style={{ marginLeft: '0.45rem', background: '#dbeafe', color: '#1e40af', padding: '1px 7px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700 }}>
                                      Pago via Mercado Pago (Estorno Automático)
                                    </span>
                                  )}
                                </div>
                                {linkedDeal && !dealAlreadyCancelled && (
                                  <button
                                    type="button"
                                    disabled={isCancellingDealId === tk.dealId}
                                    onClick={() => handleApproveOrderCancellation(tk.dealId, tk)}
                                    style={{
                                      background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '8px',
                                      padding: '0.45rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer',
                                    }}
                                  >
                                    {isCancellingDealId === tk.dealId
                                      ? 'Processando...'
                                      : 'Analisar e Responder Cancelamento'}
                                  </button>
                                )}
                                {dealAlreadyCancelled && (
                                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#166534', background: '#dcfce7', padding: '3px 9px', borderRadius: '999px' }}>
                                    Pedido já cancelado {linkedDeal.refundStatus === 'refunded' ? '(Estornado no MP)' : ''}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Mensagem original + anexo */}
                            <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: '10px', fontSize: '0.88rem', color: '#1e293b', lineHeight: 1.5, marginBottom: '0.75rem' }}>
                              {tk.message}
                              {tk.attachment && (
                                <div style={{ marginTop: '0.65rem' }}>
                                  <img src={tk.attachment} alt="Anexo do cliente" style={{ maxWidth: '280px', maxHeight: '220px', borderRadius: '8px', border: '1px solid #cbd5e1', objectFit: 'contain' }} />
                                </div>
                              )}
                            </div>

                            {/* Histórico de respostas */}
                            {replies.length > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.75rem' }}>
                                {replies.map((rp, i) => (
                                  <div key={i} style={{
                                    padding: '0.6rem 0.85rem', borderRadius: '8px', fontSize: '0.83rem',
                                    background: rp.sender === 'loja' ? '#fff7ed' : '#f1f5f9',
                                    borderLeft: rp.sender === 'loja' ? '3px solid #f97316' : '3px solid #64748b',
                                  }}>
                                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: rp.sender === 'loja' ? '#c2410c' : '#475569', marginBottom: '0.2rem' }}>
                                      {rp.authorName || (rp.sender === 'loja' ? 'Equipe da Loja' : 'Cliente')} · {rp.createdAt ? new Date(rp.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                                    </div>
                                    <div>{rp.message}</div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Campo de resposta ao cliente */}
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                              <input
                                type="text"
                                placeholder="Escreva uma resposta para o cliente (salva no portal e envia por e-mail)..."
                                value={ticketAdminReplyDrafts[tk.id] || ''}
                                onChange={(e) => setTicketAdminReplyDrafts(prev => ({ ...prev, [tk.id]: e.target.value }))}
                                style={{ flex: 1, padding: '0.6rem 0.85rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                              />
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={isSendingTicketReply === tk.id || !(ticketAdminReplyDrafts[tk.id] || '').trim()}
                                onClick={() => handleReplySupportTicket(tk)}
                                style={{ padding: '0.6rem 1.05rem', fontSize: '0.84rem' }}
                              >
                                {isSendingTicketReply === tk.id ? 'Enviando...' : 'Responder'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : supportSubTab === 'perguntas' ? (
                /* ABA 2: PERGUNTAS NOS ANÚNCIOS (ESTILO MERCADO LIVRE) */
                <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a' }}>Perguntas feitas pelos clientes dentro dos anúncios</h3>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                      Assim que você responde aqui, a resposta aparece automaticamente dentro da página do produto para ajudar este e outros clientes.
                    </p>
                  </div>
                  {productQuestions.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                      Nenhuma pergunta feita nos anúncios ainda.
                    </div>
                  ) : (
                    productQuestions.map((pq) => (
                      <div key={pq.id} style={{ border: pq.answer ? '1px solid #e2e8f0' : '1.5px solid #93c5fd', borderRadius: '12px', padding: '1rem', background: '#ffffff' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                          <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#0f172a' }}>
                            {pq.productName || 'Produto'} {pq.productSku ? <span style={{ color: '#64748b', fontWeight: 600 }}>({pq.productSku})</span> : null}
                          </div>
                          <span style={{
                            fontSize: '0.73rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px',
                            background: pq.answer ? '#dcfce7' : '#dbeafe',
                            color: pq.answer ? '#166534' : '#1d4ed8',
                          }}>
                            {pq.answer ? 'Respondida' : 'Aguardando Resposta'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '0.45rem' }}>
                          Pergunta de <strong>{pq.customerName || 'Cliente'}</strong> · {pq.createdAt ? new Date(pq.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                        </div>
                        <div style={{ background: '#f8fafc', padding: '0.7rem 0.9rem', borderRadius: '8px', fontSize: '0.88rem', color: '#1e293b', marginBottom: '0.65rem' }}>
                          "{pq.question}"
                        </div>
                        {pq.answer ? (
                          <div style={{ background: '#fff7ed', borderLeft: '3px solid #f97316', padding: '0.65rem 0.85rem', borderRadius: '6px', fontSize: '0.85rem', color: '#334155' }}>
                            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#c2410c', marginBottom: '0.15rem' }}>
                              Respondido por {pq.answeredBy || 'Loja'} · {pq.answeredAt ? new Date(pq.answeredAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                            </div>
                            {pq.answer}
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <input
                              type="text"
                              placeholder="Digite a resposta pública que aparecerá no anúncio..."
                              value={questionAnswerDrafts[pq.id] || ''}
                              onChange={e => setQuestionAnswerDrafts(prev => ({ ...prev, [pq.id]: e.target.value }))}
                              style={{ flex: 1, padding: '0.6rem 0.85rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                            />
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={isAnsweringQuestion === pq.id || !(questionAnswerDrafts[pq.id] || '').trim()}
                              onClick={() => handleAnswerProductQuestion(pq)}
                              style={{ padding: '0.6rem 1.05rem', fontSize: '0.84rem' }}
                            >
                              {isAnsweringQuestion === pq.id ? 'Publicando...' : 'Publicar Resposta'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              ) : (
                /* ABA 3: MONITOR DE FALHAS E ERROS DO SISTEMA */
                <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {/* Status do Motor de E-mail Anti-Spam */}
                  <div style={{
                    padding: '0.9rem 1.1rem', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem',
                    background: emailHealthStatus.configured ? '#f0fdf4' : '#fffbeb',
                    border: emailHealthStatus.configured ? '1px solid #86efac' : '1px solid #fde68a',
                  }}>
                    <div style={{ fontSize: '0.84rem', color: emailHealthStatus.configured ? '#166534' : '#92400e', lineHeight: 1.45 }}>
                      <strong>Entrega de E-mails (Anti-Spam):</strong>{' '}
                      {emailHealthStatus.configured
                        ? `Ativo via Resend autenticado (${emailHealthStatus.from || 'suporte@geste.app.br'}).`
                        : 'Usando modo compatibilidade (EmailJS). Configure RESEND_API_KEY no Render + DNS no Cloudflare para entregar 100% na Caixa de Entrada.'}
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}
                      onClick={() => setShowNewIncidentForm(prev => !prev)}
                    >
                      {showNewIncidentForm ? 'Fechar Formulário' : '+ Registrar Falha / Ocorrência'}
                    </button>
                  </div>

                  {showNewIncidentForm && (
                    <form onSubmit={handleCreateManualIncident} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'grid', gap: '0.75rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.3rem' }}>Módulo</label>
                          <select value={newIncidentDraft.module} onChange={e => setNewIncidentDraft(p => ({ ...p, module: e.target.value }))} style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                            <option value="Pagamentos">Pagamentos</option>
                            <option value="E-mail">E-mail</option>
                            <option value="Pedidos">Pedidos</option>
                            <option value="Estoque">Estoque</option>
                            <option value="Loja Online">Loja Online</option>
                            <option value="Sistema">Sistema</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.3rem' }}>Gravidade</label>
                          <select value={newIncidentDraft.severity} onChange={e => setNewIncidentDraft(p => ({ ...p, severity: e.target.value }))} style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                            <option value="Alta">Alta</option>
                            <option value="Média">Média</option>
                            <option value="Baixa">Baixa</option>
                          </select>
                        </div>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Resumo da falha ou problema encontrado..."
                        value={newIncidentDraft.title}
                        onChange={e => setNewIncidentDraft(p => ({ ...p, title: e.target.value }))}
                        style={{ padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                      />
                      <textarea
                        placeholder="Detalhes técnicos, pedido afetado ou passos para reproduzir..."
                        value={newIncidentDraft.details}
                        onChange={e => setNewIncidentDraft(p => ({ ...p, details: e.target.value }))}
                        style={{ padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem', minHeight: '75px' }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="submit" className="btn-primary" style={{ padding: '0.5rem 1.1rem', fontSize: '0.84rem' }}>Salvar Ocorrência</button>
                      </div>
                    </form>
                  )}

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {['TODOS', 'Novo', 'Em Análise', 'Resolvido'].map(st => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setIncidentFilterStatus(st)}
                        style={{
                          padding: '0.42rem 0.85rem', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer',
                          border: incidentFilterStatus === st ? '1px solid #dc2626' : '1px solid #cbd5e1',
                          background: incidentFilterStatus === st ? '#fef2f2' : '#ffffff',
                          color: incidentFilterStatus === st ? '#b91c1c' : '#475569',
                        }}
                      >
                        {st === 'TODOS' ? `Todas (${systemIncidents.length})` : st}
                      </button>
                    ))}
                  </div>

                  {filteredIncidents.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: '#15803d', background: '#f0fdf4', borderRadius: '12px', border: '1px dashed #86efac', fontWeight: 600 }}>
                      Nenhuma falha ativa registrada. O sistema está operando normalmente!
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      {filteredIncidents.map(inc => {
                        const sevBg = inc.severity === 'Alta' ? '#fee2e2' : inc.severity === 'Baixa' ? '#e0f2fe' : '#fef3c7';
                        const sevColor = inc.severity === 'Alta' ? '#b91c1c' : inc.severity === 'Baixa' ? '#0369a1' : '#92400e';
                        const stBg = inc.status === 'Resolvido' ? '#dcfce7' : inc.status === 'Em Análise' ? '#fef3c7' : '#fee2e2';
                        const stColor = inc.status === 'Resolvido' ? '#166534' : inc.status === 'Em Análise' ? '#92400e' : '#b91c1c';
                        return (
                          <div key={inc.id} style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.45rem' }}>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: sevBg, color: sevColor }}>
                                    {inc.severity || 'Média'}
                                  </span>
                                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#334155' }}>
                                    {inc.module || 'Sistema'}
                                  </span>
                                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: stBg, color: stColor }}>
                                    {inc.status || 'Novo'}
                                  </span>
                                  <strong style={{ fontSize: '0.94rem', color: '#0f172a' }}>{inc.title}</strong>
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.25rem' }}>
                                  Origem: {inc.source || 'sistema'}
                                  {inc.dealId ? ` · Pedido #${String(inc.dealId).slice(-6)}` : ''}
                                  {inc.customerEmail ? ` · ${inc.customerEmail}` : ''}
                                  {inc.createdAt ? ` · ${new Date(inc.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                                </div>
                              </div>
                            </div>

                            {inc.details && (
                              <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '8px', fontSize: '0.82rem', color: '#334155', marginBottom: '0.65rem', whiteSpace: 'pre-wrap' }}>
                                {inc.details}
                              </div>
                            )}

                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                              <input
                                type="text"
                                placeholder="Anotação de resolução (o que foi feito para corrigir)..."
                                value={incidentNoteDrafts[inc.id] !== undefined ? incidentNoteDrafts[inc.id] : (inc.resolutionNote || '')}
                                onChange={e => setIncidentNoteDrafts(prev => ({ ...prev, [inc.id]: e.target.value }))}
                                style={{ flex: '1 1 240px', padding: '0.48rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                              />
                              {inc.status !== 'Em Análise' && inc.status !== 'Resolvido' && (
                                <button type="button" className="btn-secondary" style={{ padding: '0.42rem 0.75rem', fontSize: '0.78rem' }} onClick={() => handleUpdateIncidentStatus(inc, 'Em Análise')}>
                                  Em Análise
                                </button>
                              )}
                              {inc.status !== 'Resolvido' && (
                                <button type="button" className="btn-primary" style={{ padding: '0.42rem 0.8rem', fontSize: '0.78rem', background: '#16a34a' }} onClick={() => handleUpdateIncidentStatus(inc, 'Resolvido')}>
                                  Marcar Resolvido
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '0.42rem 0.7rem', fontSize: '0.78rem', color: '#dc2626', borderColor: '#fecaca' }}
                                  onClick={async () => {
                                    if (!window.confirm('Remover este registro de falha?')) return;
                                    try { await deleteDoc(doc(db, 'system_incidents', inc.id)); } catch {}
                                  }}
                                >
                                  Excluir
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'produtos' && (
          <>
            <div className="toolbar glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem', borderRadius: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, color: 'var(--text-primary)' }}>Catálogo de Produtos</h2>
              <div className="toolbar-actions-group" style={{ display: 'flex', gap: '1rem' }}>
                <input type="file" id="import-excel" accept=".xlsx,.csv" style={{display: 'none'}} onChange={handleImportExcel} />
                <button className="btn-secondary" onClick={() => document.getElementById('import-excel').click()} style={{ color: '#00a650', borderColor: '#00a650' }}>
                  Importar Planilha
                </button>
                <button className="btn-secondary" onClick={() => setIsCouponModalOpen(true)} style={{ color: '#00a650', borderColor: '#00a650' }}>
                  Adicionar Cupom
                </button>
                <button className="btn-secondary" onClick={() => setIsOfferModalOpen(true)} style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}>
                  Adicionar Oferta
                </button>
                <button className="btn-primary" onClick={() => setIsModalOpen(true)}>
                  + Adicionar Produto
                </button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '1.5rem' }}>
              {items.map(item => {
                const status = getStatusDetails(item.quantity);
                return (
                  <div key={item.id} className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem', position: 'relative', overflow: 'hidden' }}>
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} style={{ width: '100%', height: '150px', objectFit: 'contain', background: '#fff', borderRadius: '0.5rem' }} />
                    ) : (
                      <div style={{ width: '100%', height: '150px', background: '#f8fafc', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                        <IconPackage size={44} strokeWidth={1.4} />
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>SKU: {item.sku}</div>
                      <h3 style={{ margin: '0.25rem 0', color: 'var(--text-primary)', fontSize: '1.1rem' }}>{item.name}</h3>
                      <div style={{ fontSize: '1.25rem', fontWeight: 'bold', color: 'var(--primary-color)' }}>R$ {Number(item.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>{item.sold || 0} vendidos</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.45rem' }}>
                        {Array.isArray(item.specifications) && item.specifications.length > 0 && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, background: '#f1f5f9', color: '#334155', padding: '0.18rem 0.5rem', borderRadius: '999px', border: '1px solid #cbd5e1' }}>
                            Ficha técnica ({item.specifications.length})
                          </span>
                        )}
                        {item.includesService && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8', padding: '0.18rem 0.5rem', borderRadius: '999px', border: '1px solid #bfdbfe' }}>
                            Com Serviço{item.serviceName ? `: ${item.serviceName}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--glass-border)' }}>
                      <div>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>Em estoque</span>
                        <span style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>{item.quantity} und</span>
                      </div>
                      <span className={`status-badge ${status.className}`}>{status.text}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <button 
                        className="btn-secondary" 
                        style={{ flex: 1, justifyContent: 'center', fontSize: '0.85rem' }}
                        onClick={() => openEditProductModal(item)}
                      >
                        Editar
                      </button>
                    </div>
                  </div>
                )
              })}
              {items.length === 0 && (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>Nenhum produto cadastrado no momento.</div>
              )}
            </div>
          </>
        )}

        {activeTab === 'estoque' && (
          <>
            <div className="toolbar glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem', borderRadius: '1rem' }}>
          <div className="search-bar">
            <span className="search-icon" style={{ display: 'flex', alignItems: 'center' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
            </span>
            <input 
              type="text" 
              placeholder="Buscar por nome, SKU, localização ou lote..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="toolbar-actions-group" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <button className="btn-secondary" onClick={() => setIsChartModalOpen(true)} style={{ color: 'var(--text-primary)' }}>
              <IconBarChart size={16} /> Ver Gráfico
            </button>
            <button
              className="btn-secondary"
              style={{ color: '#b91c1c', borderColor: '#fecaca', background: '#fef2f2', fontWeight: 700 }}
              onClick={() => setDamageModal({
                itemId: filteredItems[0]?.id || items[0]?.id || '',
                quantity: 1,
                defectType: 'Avaria no Transporte',
                disposition: 'Quarentena / Em Análise',
                note: '',
                saving: false,
              })}
              disabled={items.length === 0}
            >
              <IconAlertTriangle size={15} /> Registrar Avaria / Defeito
            </button>
            
            <button className="btn-primary" onClick={() => setIsModalOpen(true)}>
              + Adicionar Produto
            </button>
          </div>
        </div>

        <div className="table-container desktop-only-table">
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Produto</th>
                <th>Preço Unit.</th>
                <th>Localização</th>
                <th>Quantidade</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map(item => (
                <tr key={item.id}>
                  <td>{item.sku}</td>
                  <td>
                    {item.name}
                    {item.isOffer && (
                      <span style={{ marginLeft: '0.5rem', fontSize: '0.65rem', background: 'var(--danger)', color: 'white', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 'bold' }}>
                        OFERTA
                      </span>
                    )}
                  </td>
                  <td>
                    {item.isOffer ? (
                      <div>
                        <span style={{ textDecoration: 'line-through', color: 'var(--text-secondary)', fontSize: '0.75rem', marginRight: '0.5rem' }}>
                          R$ {Number(item.originalPrice).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                        </span>
                        <strong style={{ color: 'var(--danger)' }}>R$ {Number(item.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</strong>
                      </div>
                    ) : (
                      <span>R$ {Number(item.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: '#1e293b' }}>{item.location || '—'}</div>
                    {item.batchCode && (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                        <span style={{ fontSize: '0.68rem', fontWeight: 700, background: '#eef2ff', color: '#3730a3', padding: '1px 6px', borderRadius: '6px' }}>
                          Lote: {item.batchCode}
                        </span>
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{item.quantity}</div>
                    {Number(item.damagedQty || 0) > 0 && (
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#b91c1c', background: '#fee2e2', padding: '1px 6px', borderRadius: '6px', marginTop: '2px', width: 'fit-content' }}>
                        {item.damagedQty} avariada(s)
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`status-badge ${getStatusDetails(item.quantity).className}`}>
                      {getStatusDetails(item.quantity).text}
                    </span>
                  </td>
                  <td>
                    <div className="action-buttons">
                      <button className="btn-icon" onClick={() => handleUpdateQuantity(item.id, 1)} title="Entrada (Adicionar)">
                        +
                      </button>
                      <button className="btn-icon" onClick={() => handleUpdateQuantity(item.id, -1)} title="Saída (Remover)" disabled={item.quantity <= 0}>
                        -
                      </button>
                      <button className="btn-icon" onClick={() => openEditProductModal(item)} title="Ajuste Geral / Localização / CT-e">
                        <IconSliders size={15} />
                      </button>
                      <button
                        className="btn-icon"
                        disabled={item.quantity <= 0}
                        title="Registrar Avaria / Defeito neste produto"
                        style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                        onClick={() => setDamageModal({
                          itemId: item.id,
                          quantity: 1,
                          defectType: 'Defeito de Fabricação',
                          disposition: 'Quarentena / Em Análise',
                          note: '',
                          saving: false,
                        })}
                      >
                        <IconAlertTriangle size={14} />
                      </button>
                      {item.isOffer && (
                        <button 
                          className="btn-secondary" 
                          onClick={() => handleRemoveOffer(item)} 
                          title="Retirar Oferta"
                          style={{ color: 'var(--danger)', borderColor: 'var(--danger)', fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
                        >
                          Retirar Oferta
                        </button>
                      )}
                      <button className="btn-danger" onClick={() => handleDelete(item.id)}>
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Cards nativos de Estoque no Celular (<= 767px) */}
        <div className="mobile-app-cards-list">
          {filteredItems.map(item => {
            const status = getStatusDetails(item.quantity);
            return (
              <div key={`mob-${item.id}`} className="mobile-app-card">
                <div className="mobile-app-card-top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="mobile-app-card-title">
                      {item.name}
                      {item.isOffer && <span className="mobile-offer-tag">OFERTA</span>}
                    </div>
                    <div className="mobile-app-card-meta">
                      <span className="mobile-sku-chip">{item.sku}</span>
                      {item.location && <span>Local: {item.location}</span>}
                      {item.batchCode && <span style={{ color: '#4338ca', fontWeight: 700 }}>Lote: {item.batchCode}</span>}
                    </div>
                  </div>
                  <span className={`status-badge ${status.className}`}>{status.text}</span>
                </div>

                <div className="mobile-app-card-mid">
                  <div>
                    <div className="mobile-app-metric-label">Preço Unit.</div>
                    {item.isOffer ? (
                      <div className="mobile-app-price-row">
                        <span className="mobile-old-price">
                          R$ {Number(item.originalPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <strong className="mobile-current-price offer">
                          R$ {Number(item.price).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </strong>
                      </div>
                    ) : (
                      <strong className="mobile-current-price">
                        R$ {Number(item.price).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    )}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="mobile-app-metric-label">Em estoque</div>
                    <div className="mobile-qty-highlight">{item.quantity} <span>un.</span></div>
                  </div>
                </div>

                <div className="mobile-app-card-actions">
                  <div className="mobile-stepper">
                    <button
                      type="button"
                      className="mobile-stepper-btn"
                      onClick={() => handleUpdateQuantity(item.id, -1)}
                      disabled={item.quantity <= 0}
                      aria-label="Remover 1 unidade"
                    >
                      −
                    </button>
                    <span className="mobile-stepper-val">{item.quantity}</span>
                    <button
                      type="button"
                      className="mobile-stepper-btn plus"
                      onClick={() => handleUpdateQuantity(item.id, 1)}
                      aria-label="Adicionar 1 unidade"
                    >
                      +
                    </button>
                  </div>

                  <div className="mobile-card-right-btns">
                    <button
                      type="button"
                      className="mobile-card-edit-btn"
                      onClick={() => openEditProductModal(item)}
                    >
                      <IconSliders size={14} /> Editar
                    </button>
                    {item.isOffer && (
                      <button
                        type="button"
                        className="mobile-card-danger-btn"
                        onClick={() => handleRemoveOffer(item)}
                      >
                        Tirar Oferta
                      </button>
                    )}
                    <button
                      type="button"
                      className="mobile-card-danger-btn"
                      onClick={() => handleDelete(item.id)}
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {filteredItems.length === 0 && (
            <div className="mobile-app-empty">Nenhum produto encontrado.</div>
          )}
        </div>
        </>
        )}

        {activeTab === 'movimentacoes' && (
          <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
            <div className="mov-header-bar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: 0 }}>Histórico de Movimentações</h3>
              <div className="mov-filters-group" style={{ display: 'flex', gap: '0.5rem' }}>
                <button className={movementFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMovementFilter('ALL')} style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>Todas</button>
                <button className={movementFilter === 'ENTRADA' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMovementFilter('ENTRADA')} style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>↓ Entradas</button>
                <button className={movementFilter === 'SAIDA' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMovementFilter('SAIDA')} style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>↑ Saídas</button>
                <button className={movementFilter === 'TRANSFERENCIA' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMovementFilter('TRANSFERENCIA')} style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>⇄ Transferências / Lote</button>
                <button className={movementFilter === 'PERDA' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMovementFilter('PERDA')} style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>Perdas/Avarias</button>
                <button className={movementFilter === 'CLIENTE' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMovementFilter('CLIENTE')} style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>Clientes (Vendas)</button>
              </div>
            </div>
            
            <div className="table-container desktop-only-table">
              <table>
                <thead>
                  <tr>
                    <th>Data/Hora</th>
                    <th>SKU</th>
                    <th>Tipo</th>
                    <th>Qtd</th>
                    <th>Motivo</th>
                    <th>Usuário</th>
                    <th>Cliente</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.filter(m => (movementFilter === 'ALL' || (movementFilter === 'CLIENTE' && (m.client || m.reason?.includes('(Cliente:'))) || m.type === movementFilter)).map(m => (
                    <tr key={m.id}>
                      <td>{new Date(m.date).toLocaleString('pt-BR')}</td>
                      <td>{m.sku}</td>
                      <td>
                        <span
                          className={`status-badge ${m.type === 'ENTRADA' ? 'status-in-stock' : m.type === 'SAIDA' ? 'status-low-stock' : m.type === 'PERDA' ? 'status-critical' : 'status-low-stock'}`}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.4rem', width: 'fit-content',
                            ...(m.type === 'TRANSFERENCIA' ? { background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe' } : {})
                          }}
                        >
                          {m.type === 'ENTRADA' ? '↓' : m.type === 'SAIDA' ? '↑' : m.type === 'TRANSFERENCIA' ? '⇄' : <IconSliders size={13} />} {m.type === 'TRANSFERENCIA' ? 'TRANSFERÊNCIA' : m.type}
                        </span>
                      </td>
                      <td>{m.quantity}</td>
                      <td>
                        <div>{m.reason}</div>
                        {(m.fromLocation || m.toLocation || m.batchCode) && (
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.25rem', alignItems: 'center' }}>
                            {m.fromLocation && m.toLocation && m.type === 'TRANSFERENCIA' && (
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#f8fafc', border: '1px solid #cbd5e1', color: '#334155', padding: '1px 7px', borderRadius: '6px' }}>
                                {m.fromLocation} → {m.toLocation}
                              </span>
                            )}
                            {m.batchCode && (
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#eef2ff', color: '#3730a3', padding: '1px 7px', borderRadius: '6px' }}>
                                Lote: {m.batchCode}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td>{m.user}</td>
                      <td>{m.client || (m.reason?.includes('(Cliente:') ? m.reason.split('(Cliente:')[1].replace(')','') : "-")}</td>
                    </tr>
                  ))}
                  {movements.filter(m => (movementFilter === 'ALL' || (movementFilter === 'CLIENTE' && (m.client || m.reason?.includes('(Cliente:'))) || m.type === movementFilter)).length === 0 && (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>Nenhuma movimentação encontrada para este filtro.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Cards nativos de Movimentações no Celular (<= 767px) */}
            <div className="mobile-app-cards-list">
              {movements.filter(m => (movementFilter === 'ALL' || (movementFilter === 'CLIENTE' && (m.client || m.reason?.includes('(Cliente:'))) || m.type === movementFilter)).map(m => {
                const clientLabel = m.client || (m.reason?.includes('(Cliente:') ? m.reason.split('(Cliente:')[1].replace(')', '').trim() : '');
                return (
                  <div key={`mob-mov-${m.id}`} className="mobile-app-card">
                    <div className="mobile-app-card-top">
                      <span
                        className={`status-badge ${m.type === 'ENTRADA' ? 'status-in-stock' : m.type === 'SAIDA' ? 'status-low-stock' : m.type === 'PERDA' ? 'status-critical' : 'status-low-stock'}`}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                          ...(m.type === 'TRANSFERENCIA' ? { background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe' } : {})
                        }}
                      >
                        {m.type === 'ENTRADA' ? '↓' : m.type === 'SAIDA' ? '↑' : m.type === 'TRANSFERENCIA' ? '⇄' : <IconSliders size={12} />} {m.type === 'TRANSFERENCIA' ? 'TRANSFERÊNCIA' : m.type}
                      </span>
                      <strong className={`mobile-mov-qty ${m.type === 'ENTRADA' ? 'in' : m.type === 'TRANSFERENCIA' ? '' : 'out'}`} style={m.type === 'TRANSFERENCIA' ? { color: '#3730a3' } : undefined}>
                        {m.type === 'ENTRADA' ? '+' : m.type === 'TRANSFERENCIA' ? '' : '-'}{m.quantity} un.
                      </strong>
                    </div>
                    <div className="mobile-app-card-title" style={{ marginTop: '0.45rem' }}>{m.reason || 'Movimentação'}</div>
                    {m.cteNumber && (
                      <div style={{ marginTop: '0.3rem', fontSize: '0.75rem', fontWeight: 700, color: '#3730a3' }}>
                        CT-e: {m.cteNumber}
                      </div>
                    )}
                    <div className="mobile-app-card-meta" style={{ marginTop: '0.35rem' }}>
                      <span className="mobile-sku-chip">{m.sku}</span>
                      <span>{new Date(m.date).toLocaleString('pt-BR')}</span>
                    </div>
                    <div className="mobile-mov-footer">
                      <span>Por: <strong>{m.user || 'Sistema'}</strong></span>
                      {clientLabel && <span>Cliente: <strong>{clientLabel}</strong></span>}
                    </div>
                  </div>
                );
              })}
              {movements.filter(m => (movementFilter === 'ALL' || (movementFilter === 'CLIENTE' && (m.client || m.reason?.includes('(Cliente:'))) || m.type === movementFilter)).length === 0 && (
                <div className="mobile-app-empty">Nenhuma movimentação encontrada para este filtro.</div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'relatorios' && !isTabLocked('relatorios') && !isManager && (
          <div className="glass-panel" style={{ padding: '2.5rem 1.5rem', borderRadius: '1rem', textAlign: 'center', maxWidth: '560px', margin: '1rem auto' }}>
            <div style={{ width: '54px', height: '54px', borderRadius: '16px', background: '#fff7ed', color: '#ea580c', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.85rem' }}>
              <IconLock size={24} />
            </div>
            <h3 style={{ margin: '0 0 0.45rem', color: '#0f172a', fontSize: '1.15rem', fontWeight: 800 }}>
              Acesso Gerencial (Relatórios e Detalhamento)
            </h3>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.88rem', color: '#64748b', lineHeight: 1.55 }}>
              Os relatórios gerenciais, Curva ABC e indicadores detalhados são exclusivos para <strong>Administrador</strong> e <strong>Subadministrador</strong>. Caso precise deste acesso, solicite ao Administrador da empresa para atualizar o seu cargo em <strong>Sistema → Equipe</strong>.
            </p>
            <button type="button" className="btn-primary" onClick={() => setActiveTab('estoque')}>
              Voltar ao Estoque
            </button>
          </div>
        )}

        {activeTab === 'relatorios' && !isTabLocked('relatorios') && isManager && (() => {
          // Calculate ABC Curve data
          const totalInventoryValue = items.reduce((sum, item) => sum + ((item.quantity || 0) * item.price), 0);
          let accumulatedValue = 0;
          
          const abcItems = [...items]
            .map(item => ({ ...item, totalValue: (item.quantity || 0) * item.price }))
            .sort((a, b) => b.totalValue - a.totalValue)
            .map(item => {
              accumulatedValue += item.totalValue;
              const accumulatedPercentage = totalInventoryValue > 0 ? (accumulatedValue / totalInventoryValue) * 100 : 0;
              let curva = 'C';
              if (accumulatedPercentage <= 80) curva = 'A';
              else if (accumulatedPercentage <= 95) curva = 'B';
              
              const isHighDemand = (item.sold || 0) > 0 && item.quantity > 0 && item.quantity <= 15;
              
              // Critérios Inteligentes de Reposição
              const sold = item.sold || 0;
              const isSellingFast = sold > 0 && item.quantity <= (sold * 0.3); // Estoque menor que 30% do total vendido
              const needsRestock = 
                (curva === 'A' && item.quantity <= 15) || 
                (curva === 'B' && item.quantity <= 10) || 
                (curva === 'C' && item.quantity <= 5) || 
                isSellingFast;
              
              return { ...item, curva, isHighDemand, needsRestock };
            });

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              {/* Curva ABC */}
              <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
                <h3 style={{ marginBottom: '0.5rem' }}>Curva ABC (Por Valor em Estoque)</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem', marginTop: 0 }}>
                  Curva A (Top 80% do valor acumulado), Curva B (Próximos 15%), Curva C (Últimos 5%). Produtos da Curva A representam a maior parte do seu investimento em estoque!
                </p>
                <div className="table-container desktop-only-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Classificação</th>
                        <th>Produto</th>
                        <th>SKU</th>
                        <th>Quantidade</th>
                        <th>Valor Vendido (Saídas)</th>
                        <th>Ação Recomendada</th>
                      </tr>
                    </thead>
                    <tbody>
                      {abcItems.map(item => (
                        <tr key={item.id}>
                          <td>
                            <span style={{ 
                              padding: '0.2rem 0.6rem', borderRadius: '4px', fontWeight: 'bold',
                              background: item.curva === 'A' ? '#fee2e2' : item.curva === 'B' ? '#fef3c7' : '#e0e7ff',
                              color: item.curva === 'A' ? '#991b1b' : item.curva === 'B' ? '#92400e' : '#3730a3'
                            }}>
                              Curva {item.curva}
                            </span>
                          </td>
                          <td>{item.name} {item.isHighDemand && <span style={{ marginLeft: '0.5rem', background: '#ee4d2d', color: '#fff', fontSize: '0.65rem', padding: '0.15rem 0.45rem', borderRadius: '4px', fontWeight: 600 }}>Últimas Unidades</span>}</td>
                          <td>{item.sku}</td>
                          <td>
                    <div style={{ fontWeight: 700 }}>{item.quantity}</div>
                    {Number(item.damagedQty || 0) > 0 && (
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#b91c1c', background: '#fee2e2', padding: '1px 6px', borderRadius: '6px', marginTop: '2px', width: 'fit-content' }}>
                        {item.damagedQty} avariada(s)
                      </div>
                    )}
                  </td>
                          <td><strong>R$ {item.totalValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</strong></td>
                          <td>
                            {item.needsRestock ? (
                              <button className="btn-primary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.75rem', background: 'var(--danger)', boxShadow: 'none' }} onClick={() => { setActiveTab('compras'); setIsOrderModalOpen(true); }}>
                                 Reposição Imediata
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Estoque Adequado</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Cards nativos de Curva ABC no Celular */}
                <div className="mobile-app-cards-list">
                  {abcItems.map(item => (
                    <div key={`mob-abc-${item.id}`} className="mobile-app-card">
                      <div className="mobile-app-card-top">
                        <span style={{
                          padding: '0.22rem 0.6rem', borderRadius: '999px', fontWeight: 700, fontSize: '0.74rem',
                          background: item.curva === 'A' ? '#fee2e2' : item.curva === 'B' ? '#fef3c7' : '#e0e7ff',
                          color: item.curva === 'A' ? '#991b1b' : item.curva === 'B' ? '#92400e' : '#3730a3'
                        }}>
                          Curva {item.curva}
                        </span>
                        <span className="mobile-sku-chip">{item.sku}</span>
                      </div>
                      <div className="mobile-app-card-title" style={{ marginTop: '0.45rem' }}>{item.name}</div>
                      <div className="mobile-app-card-mid" style={{ marginTop: '0.5rem' }}>
                        <div>
                          <div className="mobile-app-metric-label">Valor em Estoque</div>
                          <strong className="mobile-current-price">R$ {item.totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="mobile-app-metric-label">Qtd</div>
                          <div className="mobile-qty-highlight">{item.quantity} <span>un.</span></div>
                        </div>
                      </div>
                      {item.needsRestock ? (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ width: '100%', justifyContent: 'center', marginTop: '0.65rem', padding: '0.6rem', fontSize: '0.82rem', background: 'var(--danger)', boxShadow: 'none' }}
                          onClick={() => { setActiveTab('compras'); setIsOrderModalOpen(true); }}
                        >
                          Reposição Imediata
                        </button>
                      ) : (
                        <div style={{ marginTop: '0.5rem', fontSize: '0.78rem', color: '#059669', fontWeight: 600 }}>Estoque Adequado</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Giro de Estoque */}
              <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
                <h3 style={{ marginBottom: '0.5rem' }}>Giro de Estoque (Tempo Parado)</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem', marginTop: 0 }}>
                  Acompanhe há quanto tempo seus produtos não têm movimentação.
                </p>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th>Produto</th>
                        <th>SKU</th>
                        <th>Última Movimentação</th>
                        <th>Dias Parado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...items].sort((a, b) => new Date(a.lastMovementDate) - new Date(b.lastMovementDate)).map(item => {
                        const days = Math.floor((new Date() - new Date(item.lastMovementDate)) / (1000 * 60 * 60 * 24));
                        const statusColor = days > 60 ? '#ef4444' : days > 30 ? '#f59e0b' : '#10b981';
                        
                        return (
                          <tr key={item.id}>
                            <td>
                              <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: statusColor, boxShadow: `0 0 5px ${statusColor}` }}></div>
                            </td>
                            <td>{item.name}</td>
                            <td>{item.sku}</td>
                            <td>{new Date(item.lastMovementDate).toLocaleDateString('pt-BR')}</td>
                            <td>
                              <span style={{ color: days > 60 ? 'var(--danger)' : days > 30 ? 'var(--warning)' : 'var(--text-primary)', fontWeight: days > 30 ? 'bold' : 'normal' }}>
                                {days} dias
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Relatório de Prejuízos, Avarias e Impacto no Estoque */}
              {(() => {
                const lossMovements = movements.filter(m => m.type === 'PERDA').sort((a, b) => new Date(b.date) - new Date(a.date));
                const totalDamagedUnits = lossMovements.reduce((sum, m) => sum + Number(m.quantity || 0), 0);
                const totalLossValue = lossMovements.reduce((sum, m) => {
                  const it = items.find(i => i.sku === m.sku || i.id === m.itemId);
                  return sum + (m.lossValue !== undefined ? Number(m.lossValue) : (it ? Number(it.price || 0) * Number(m.quantity || 0) : 0));
                }, 0);
                const quarantineUnits = items.reduce((sum, i) => sum + Number(i.damagedQty || 0), 0);
                const lossPctOfStock = totalInventoryValue > 0 ? ((totalLossValue / totalInventoryValue) * 100) : 0;

                return (
                  <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', marginTop: '1.5rem' }}>
                    <h3 style={{ marginBottom: '0.45rem', color: 'var(--danger)' }}>Controle de Avarias, Defeitos e Prejuízos (Perdas)</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem', marginTop: 0 }}>
                      Itens com defeito ou avaria são retirados do estoque vendável (sem distorcer o Giro de Vendas), separados em quarentena e contabilizados abaixo.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
                      <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '0.8rem 1rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#b91c1c', textTransform: 'uppercase' }}>Unidades Avariadas/Perdidas</div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#7f1d1d' }}>{totalDamagedUnits} un.</div>
                      </div>
                      <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '0.8rem 1rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#c2410c', textTransform: 'uppercase' }}>Em Quarentena / Análise</div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#9a3412' }}>{quarantineUnits} un.</div>
                      </div>
                      <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '0.8rem 1rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#b91c1c', textTransform: 'uppercase' }}>Prejuízo Acumulado</div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#991b1b' }}>
                          R$ {totalLossValue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                      <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '0.8rem 1rem' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Impacto s/ Estoque</div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0f172a' }}>{lossPctOfStock.toFixed(2)}%</div>
                      </div>
                    </div>
                    <div className="table-container">
                      <table>
                        <thead>
                          <tr>
                            <th>Data</th>
                            <th>Produto (SKU)</th>
                            <th>Motivo / Destino</th>
                            <th>Qtd Perdida</th>
                            <th>Prejuízo Estimado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lossMovements.length > 0 ? (
                            lossMovements.map(m => {
                              const item = items.find(i => i.sku === m.sku || i.id === m.itemId);
                              const val = m.lossValue !== undefined ? Number(m.lossValue) : ((item ? item.price : 0) * m.quantity);
                              return (
                                <tr key={m.id}>
                                  <td>{new Date(m.date).toLocaleDateString('pt-BR')}</td>
                                  <td>{item ? `${item.name} (${item.sku})` : (m.itemName ? `${m.itemName} (${m.sku})` : 'Produto Excluído')}</td>
                                  <td>{m.reason}</td>
                                  <td>{m.quantity} und</td>
                                  <td style={{ color: 'var(--danger)', fontWeight: 'bold' }}>R$ {val.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                                </tr>
                              );
                            })
                          ) : (
                            <tr>
                              <td colSpan="5" style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-secondary)' }}>Nenhum registro de avaria ou perda.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

            </div>
          );
        })()}

        {activeTab === 'compras' && !isTabLocked('compras') && (
          <>
            <div className="toolbar glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem', borderRadius: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, color: 'var(--text-primary)' }}>Gestão de Compras (Fornecedores)</h2>
              <button className="btn-primary" onClick={() => setIsOrderModalOpen(true)}>
                + Novo Pedido
              </button>
            </div>
            
            <div className="kanban-board">
              {['Requisição', 'Pedido de Compra', 'Aprovação', 'Faturado pelo Fornecedor', 'Recebido'].map(status => (
                <div key={status} className="kanban-column">
                  <h3>{status}</h3>
                  {orders.filter(o => o.status === status).map(order => (
                    <div key={order.id} className="kanban-card" onClick={() => setSelectedOrder(order)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>NF-e Nº {order.document || 'S/N'}</span>
                        <span style={{ fontSize: '1.2rem', cursor: 'pointer', color: 'var(--text-secondary)' }}>⋮</span>
                      </div>
                      <h4>{order.supplier}</h4>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0' }}>Emissão: {order.issueDate ? new Date(order.issueDate).toLocaleDateString('pt-BR') : 'N/A'}</p>
                      
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
                        <span className="card-value" style={{ fontSize: '1.1rem' }}>R$ {Number(order.totalValue).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                        {status === 'Recebido' ? (
                          <span style={{ fontSize: '0.85rem', color: 'var(--success)', fontWeight: 'bold' }}>▷ Concluído</span>
                        ) : (
                          <button className="advance-btn" onClick={(e) => { e.stopPropagation(); advanceOrderStatus(order.id, status); }}>
                            Avançar
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{marginLeft: '4px'}}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {orders.filter(o => o.status === status).length === 0 && (
                    <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1rem' }}>Vazio</p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === 'crm' && !isTabLocked('crm') && (
          <>
            <div className="toolbar glass-panel crm-toolbar" style={{ padding: '1.5rem', marginBottom: '1.5rem', borderRadius: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="crm-toolbar-left">
                <h2 style={{ margin: 0, color: 'var(--text-primary)' }}>Controle de Vendas (CRM)</h2>
                <div className="crm-subtabs" style={{ display: 'flex', gap: '1rem', marginTop: '0.75rem' }}>
                  <button className={crmTab === 'dashboard' ? 'btn-primary' : 'btn-secondary'} onClick={() => setCrmTab('dashboard')} style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                    <span className="desktop-label">Dashboard de Vendas</span>
                    <span className="mobile-label">Resumo</span>
                  </button>
                  <button className={crmTab === 'funil' ? 'btn-primary' : 'btn-secondary'} onClick={() => setCrmTab('funil')} style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                    <span className="desktop-label">Funil de Negociações (Kanban)</span>
                    <span className="mobile-label">Funil</span>
                  </button>
                  <button className={crmTab === 'graficos' ? 'btn-primary' : 'btn-secondary'} onClick={() => setCrmTab('graficos')} style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                    <span className="desktop-label">Gráficos de Finanças e Crescimento</span>
                    <span className="mobile-label">Gráficos</span>
                  </button>
                </div>
              </div>
              <div className="crm-toolbar-right" style={{ display: 'flex', gap: '1rem' }}>
                <button className="btn-secondary" onClick={() => setIsNfeListModalOpen(true)} style={{ color: 'var(--text-primary)' }}>
                  Minhas Notas Fiscais
                </button>
              </div>
            </div>
            
            {crmTab === 'dashboard' && (
              <div className="crm-dashboard">
                <div className="crm-main-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
                  
                  {/* Left Column: Vendas and Meta */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
                      <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)' }}>Vendas (Mês atual)</h3>
                      <div style={{ fontSize: '2.5rem', color: 'var(--primary-color)', fontWeight: 'bold' }}>
                        R$ {totalWonValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                      </div>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '0.5rem 0 0 0' }}>
                        {deals.filter(d => d.status === 'Ganho').length} vendas realizadas
                      </p>
                    </div>

                    <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                        <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Meta de vendas</h3>
                        {isEditingGoal ? (
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <input type="number" value={salesGoal} onChange={e => setSalesGoal(Number(e.target.value))} style={{ padding: '0.2rem', width: '100px' }} />
                            <button onClick={() => setIsEditingGoal(false)} style={{ background: 'var(--success)', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', padding: '0 0.5rem' }}>Salvar</button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.75rem', background: '#e2e8f0', padding: '0.2rem 0.5rem', borderRadius: '4px' }}>Fixo: Do mês atual</span>
                            {isAdmin && (
                              <span style={{ fontSize: '0.8rem', cursor: 'pointer', color: 'var(--primary-color)' }} onClick={() => setIsEditingGoal(true)}>Editar</span>
                            )}
                          </div>
                        )}
                      </div>
                      
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', margin: '2rem 0' }}>
                        <div style={{ position: 'relative', width: '120px', height: '120px', borderRadius: '50%', background: `conic-gradient(var(--primary-color) ${(Number(salesGoal) > 0 ? (totalWonValue / Number(salesGoal)) * 100 : 0)}%, #e2e8f0 0)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <div style={{ width: '90px', height: '90px', borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                            {Number(salesGoal) > 0 ? Math.min(100, ((totalWonValue / Number(salesGoal)) * 100)).toFixed(1) : 0}%
                          </div>
                        </div>
                        <div>
                          <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Já vendeu</p>
                          <h3 style={{ margin: '0 0 1rem 0', color: 'var(--primary-color)' }}>R$ {totalWonValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</h3>
                          <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Da meta de</p>
                          <h3 style={{ margin: 0, color: '#3b82f6' }}>R$ {salesGoal.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</h3>
                        </div>
                      </div>

                      <h4 style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', marginBottom: '1rem' }}>Vendas por Vendedor</h4>
                      <div style={{ width: '100%', height: '150px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={salesBySalespersonData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} style={{ fontSize: '0.75rem', fontWeight: 'bold' }} />
                            <YAxis axisLine={false} tickLine={false} tickFormatter={(val) => `R$${val/1000}k`} style={{ fontSize: '0.75rem' }} />
                            <Tooltip formatter={(value) => [`R$ ${value.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`, 'Vendas']} cursor={{ fill: 'rgba(0,0,0,0.05)' }} />
                            <Bar dataKey="vendas" fill="var(--primary-color)" radius={[4, 4, 0, 0]} barSize={30}>
                              <LabelList dataKey="vendas" position="top" formatter={(val) => `R$${val.toFixed(0)}`} style={{ fontSize: '0.7rem', fill: 'var(--text-secondary)' }} />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Finanças & Clientes */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div className="crm-finance-row" style={{ display: 'flex', gap: '1.5rem' }}>
                      <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                          <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Lucro</h3>
                        </div>
                        <div style={{ fontSize: '2.5rem', color: 'var(--success)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          ↓ R$ {(totalWonValue - (totalPaidExpenses + totalPendingExpenses)).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                        </div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {receivedByPix > 0 && <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '99px' }}>PIX: R$ {receivedByPix.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>}
                          {receivedByCard > 0 && <span style={{ background: '#f0fdf4', color: '#15803d', padding: '2px 8px', borderRadius: '99px' }}>Cartão: R$ {receivedByCard.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>}
                          {receivedByCredit > 0 && <span style={{ background: '#fef9c3', color: '#854d0e', padding: '2px 8px', borderRadius: '99px' }}>Crediário: R$ {receivedByCredit.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>}
                          {receivedByOther > 0 && <span style={{ background: '#f3f4f6', color: '#374151', padding: '2px 8px', borderRadius: '99px' }}>Outros: R$ {receivedByOther.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>}
                          {totalWonValue === 0 && <span style={{ color: '#999' }}>Nenhuma venda ainda</span>}
                        </div>
                      </div>
                      <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                          <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Contas a pagar</h3>
                          <button className="btn-primary" style={{ fontSize: '0.75rem', padding: '4px 10px' }} onClick={() => setIsExpenseModalOpen(true)}>+ Despesa</button>
                        </div>
                        <div style={{ fontSize: '2.5rem', color: 'var(--danger)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          ↑ R$ {totalPendingExpenses.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                        </div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.5rem', display: 'flex', gap: '0.75rem' }}>
                          <span style={{ color: '#dc2626' }}>Pendente: R$ {totalPendingExpenses.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                          <span style={{ color: '#16a34a' }}>Pago: R$ {totalPaidExpenses.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                        </div>
                        {expenses.length > 0 && (
                          <div style={{ marginTop: '0.75rem', maxHeight: '100px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {expenses.slice(0, 5).map(exp => (
                              <div key={exp.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', background: exp.status === 'Pago' ? '#f0fdf4' : '#fff7ed', padding: '4px 8px', borderRadius: '6px' }}>
                                <span style={{ color: '#333', flex: 1 }}>{exp.description}</span>
                                <span style={{ fontWeight: 'bold', color: exp.status === 'Pago' ? '#16a34a' : '#dc2626', marginLeft: '0.5rem' }}>R$ {Number(exp.amount).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                                <button onClick={() => handleToggleExpenseStatus(exp)} style={{ marginLeft: '0.5rem', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.7rem', color: exp.status === 'Pago' ? '#dc2626' : '#16a34a', padding: '2px 5px' }}>
                                  {exp.status === 'Pago' ? '↩ Reverter' : '✓ Pago'}
                                </button>
                                <button onClick={() => handleDeleteExpense(exp.id)} style={{ marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: '#aaa', fontSize: '0.85rem' }}>✕</button>
                              </div>
                            ))}
                          </div>
                        )}
                        {expenses.length === 0 && <p style={{ fontSize: '0.8rem', color: '#999', margin: '0.5rem 0 0' }}>Nenhuma despesa cadastrada</p>}
                      </div>
                    </div>

                    {/* Controle de Clientes */}
                    <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem', flex: 1 }}>
                      <h2 style={{ textAlign: 'center', color: 'var(--text-primary)', marginBottom: '1.5rem' }}>Controle de Clientes</h2>
                      <div className="crm-clients-summary" style={{ display: 'flex', justifyContent: 'space-between', textAlign: 'center', marginBottom: '2rem' }}>
                        <div>
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 0.5rem 0' }}>Vendas no período</p>
                          <h3 style={{ color: 'var(--primary-color)', margin: 0 }}>R$ {totalWonValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</h3>
                        </div>
                        <div>
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 0.5rem 0' }}>Peças vendidas</p>
                          <h3 style={{ color: 'var(--primary-color)', margin: 0 }}>{deals.filter(d => d.status === 'Ganho').reduce((acc, curr) => acc + curr.products.reduce((a,c) => a + Number(c.quantity),0), 0)}</h3>
                        </div>
                        <div>
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 0.5rem 0' }}>Ticket médio</p>
                          <h3 style={{ color: 'var(--primary-color)', margin: 0 }}>R$ {avgTicket.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</h3>
                        </div>
                        <div>
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 0.5rem 0' }}>Clientes que compraram</p>
                          <h3 style={{ color: 'var(--primary-color)', margin: 0 }}>{deals.filter(d => d.status === 'Ganho').length}</h3>
                        </div>
                      </div>

                      <div className="crm-clients-lists" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                            <h4 style={{ margin: 0 }}>Top clientes (Mês)</h4>
                          </div>
                          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                            {(() => {
                              const ganhoDeals = deals.filter(d => d.status === 'Ganho');
                              const clientTotals = {};
                              ganhoDeals.forEach(d => {
                                const clientName = d.client || 'Desconhecido';
                                if (!clientTotals[clientName]) clientTotals[clientName] = 0;
                                clientTotals[clientName] += Number(d.value);
                              });
                              const topClients = Object.entries(clientTotals)
                                .sort((a, b) => b[1] - a[1])
                                .slice(0, 4)
                                .map(entry => ({ client: entry[0], value: entry[1] }));
                              
                              if (topClients.length === 0) return <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Nenhum ganho registrado.</p>;
                              
                              return topClients.map((d, i) => (
                                <li key={i} style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '0.5rem 0', borderBottom: '1px solid #f1f5f9' }}>
                                  <div style={{ width: '25px', height: '25px', borderRadius: '50%', background: i===0?'#fbbf24':i===1?'#9ca3af':i===2?'#b45309':'#e2e8f0', color: i===3?'#000':'#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 'bold' }}>{i+1}</div>
                                  <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 'bold', fontSize: '0.85rem' }}>{d.client}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Comprou R$ {Number(d.value).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                                  </div>
                                </li>
                              ));
                            })()}
                          </ul>
                        </div>
                        
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                            <h4 style={{ margin: 0 }}>Clientes aniversariantes</h4>
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.7rem', background: '#e2e8f0', padding: '0.2rem 0.4rem', borderRadius: '4px' }}>Do dia atual</span>
                              <button onClick={() => setIsBirthdayMessageModalOpen(true)} style={{ background: '#3b82f6', color: 'white', border: 'none', borderRadius: '4px', padding: '0.2rem 0.5rem', fontSize: '0.75rem', cursor: 'pointer' }}>Modelar</button>
                            </div>
                          </div>
                          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                            {customers.filter(c => {
                              if (!c.birthday) return false;
                              const bDate = new Date(c.birthday + 'T12:00:00');
                              const today = new Date();
                              return bDate.getDate() === today.getDate() && bDate.getMonth() === today.getMonth();
                            }).map((c, idx) => (
                              <li key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid #f1f5f9' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  {c.profileImage ? (
                                    <img src={c.profileImage} alt={c.name} style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }} />
                                  ) : (
                                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#60a5fa', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.85rem' }}>
                                      {c.name ? c.name.charAt(0).toUpperCase() : <IconUser size={16} />}
                                    </div>
                                  )}
                                  <div>
                                    <div style={{ fontWeight: 'bold', fontSize: '0.85rem' }}>{c.name}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{c.phone}</div>
                                  </div>
                                </div>
                                <button onClick={() => handleSendBirthday(c)} style={{ background: '#25D366', color: 'white', border: 'none', borderRadius: '4px', padding: '0.3rem 0.6rem', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
                                  </svg>
                                  ENVIAR
                                </button>
                              </li>
                            ))}
                            {customers.filter(c => {
                              if (!c.birthday) return false;
                              const bDate = new Date(c.birthday + 'T12:00:00');
                              const today = new Date();
                              return bDate.getDate() === today.getDate() && bDate.getMonth() === today.getMonth();
                            }).length === 0 && (
                              <li style={{ padding: '1rem 0', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Nenhum aniversariante hoje.</li>
                            )}
                          </ul>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>
              </div>
            )}

            
              {crmTab === 'graficos' && (() => {
                // Processamento dos dados para os gráficos
                const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
                const currentYear = new Date().getFullYear();
                
                // Mapear dados para os 12 meses
                const chartData = months.map((month, index) => {
                  let monthData = { name: month, lucro: 0, despesas: 0, vendas: 0, pedidos: 0, clientes: 0, acessos: 0 };
                  
                  // Filtrar por mês e ano atual
                  const isInMonth = (dateStr) => {
                    if (!dateStr) return false;
                    const d = new Date(dateStr);
                    return d.getMonth() === index && d.getFullYear() === currentYear;
                  };

                  // Despesas
                  const monthExpenses = expenses.filter(e => isInMonth(e.dueDate) || isInMonth(e.date) || isInMonth(e.createdAt));
                  monthData.despesas = monthExpenses.reduce((sum, e) => sum + (parseFloat(e.amount || e.value) || 0), 0);
                  
                  // Pedidos (Usamos os negócios ganhos ou pedidos registrados)
                  const monthDeals = deals.filter(d => d.status === 'Ganho' && (isInMonth(d.updatedAt) || isInMonth(d.date) || isInMonth(d.createdAt)));
                  const monthOrders = orders.filter(o => isInMonth(o.date) || isInMonth(o.createdAt));
                  monthData.pedidos = monthOrders.length > 0 ? monthOrders.length : monthDeals.length;
                  
                  // Vendas (Valor total dos pedidos ou negócios ganhos)
                  monthData.vendas = monthDeals.reduce((sum, d) => sum + (parseFloat(d.value) || 0), 0);
                  
                  if (monthData.vendas === 0) {
                    monthData.vendas = monthOrders.reduce((sum, o) => sum + (parseFloat(o.total) || 0), 0);
                  }

                  // Lucro
                  monthData.lucro = monthData.vendas - monthData.despesas;

                  // Clientes
                  const uniqueClients = new Set();
                  monthOrders.forEach(o => {
                    if (o.customerCpf) uniqueClients.add(o.customerCpf);
                    else if (o.customerName) uniqueClients.add(o.customerName);
                  });
                  monthDeals.forEach(d => {
                    if (d.customerCpf) uniqueClients.add(d.customerCpf);
                    else if (d.customerName) uniqueClients.add(d.customerName);
                  });
                  monthData.clientes = uniqueClients.size;

                  // Acessos
                  const monthViews = pageViews.filter(v => isInMonth(v.timestamp));
                  monthData.acessos = monthViews.length;

                  return monthData;
                });

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', marginBottom: '2rem' }}>
                    
                    {/* Tabela/Gráfico de Finanças */}
                    <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
                      <h3 style={{ margin: '0 0 1.5rem 0', color: 'var(--text-primary)' }}>Finanças (Ano Atual)</h3>
                      <div style={{ width: '100%', height: '400px' }}>
                        <ResponsiveContainer>
                          <LineChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="name" />
                            <YAxis />
                            <Tooltip formatter={(value) => 'R$ ' + value.toLocaleString('pt-BR', {minimumFractionDigits: 2})} />
                            <Legend />
                            <Line type="monotone" name="Lucro" dataKey="lucro" stroke="#10b981" strokeWidth={2} />
                            <Line type="monotone" name="Despesas" dataKey="despesas" stroke="#ef4444" strokeWidth={2} />
                            <Line type="monotone" name="Vendas" dataKey="vendas" stroke="#3b82f6" strokeWidth={2} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Tabela/Gráfico de Crescimento */}
                    <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
                      <h3 style={{ margin: '0 0 1.5rem 0', color: 'var(--text-primary)' }}>Crescimento (Ano Atual)</h3>
                      <div style={{ width: '100%', height: '400px' }}>
                        <ResponsiveContainer>
                          <LineChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="name" />
                            <YAxis />
                            <Tooltip />
                            <Legend />
                            <Line type="monotone" name="Nº de Pedidos" dataKey="pedidos" stroke="#8b5cf6" strokeWidth={2} />
                            <Line type="monotone" name="Nº de Clientes" dataKey="clientes" stroke="#f59e0b" strokeWidth={2} />
                            <Line type="monotone" name="Nº de Acessos ao Site" dataKey="acessos" stroke="#06b6d4" strokeWidth={2} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                  </div>
                );
              })()}

              {crmTab === 'funil' && (
              <>
                <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
                  <div className="glass-panel" style={{ flex: '1 1 400px', padding: '1.5rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column' }}>
                    <h3 style={{ margin: '0 0 1rem 0', color: 'var(--text-primary)' }}>Funil de Negociações</h3>
                    <div style={{ width: '100%', height: '300px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', width: '100%', paddingTop: '1rem' }}>
                        {funnelData.map((stage, idx) => {
                          const widthPercent = 100 - (idx * 15);
                          return (
                            <div key={idx} style={{ 
                              width: `${widthPercent}%`, 
                              backgroundColor: stage.fill, 
                              padding: '1rem 1.5rem',
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'center', 
                              color: 'white', 
                              fontWeight: 'bold',
                              clipPath: 'polygon(0 0, 100% 0, 95% 100%, 5% 100%)',
                              transition: 'transform 0.2s',
                              cursor: 'default'
                            }} 
                            onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.02)'}
                            onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                            title={`R$ ${stage.actualValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`}>
                              <span style={{ textShadow: '1px 1px 2px rgba(0,0,0,0.3)' }}>{stage.name}</span>
                              <span style={{ textShadow: '1px 1px 2px rgba(0,0,0,0.3)' }}>{stage.count} neg. (R$ {stage.actualValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})})</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

              {/* Metric Cards & Vendas por Vendedor */}
              <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="stat-card glass-panel" style={{ borderRadius: '1rem', justifyContent: 'center' }}>
                    <span className="stat-title">Valor em Aberto (Funil)</span>
                    <span className="stat-value" style={{ color: 'var(--primary-color)' }}>R$ {totalCrmValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="stat-card glass-panel" style={{ borderRadius: '1rem', justifyContent: 'center' }}>
                    <span className="stat-title">Vendas Ganhas</span>
                    <span className="stat-value" style={{ color: 'var(--success)' }}>R$ {totalWonValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="stat-card glass-panel" style={{ borderRadius: '1rem', justifyContent: 'center' }}>
                    <span className="stat-title">Ticket Médio</span>
                    <span className="stat-value">R$ {avgTicket.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="stat-card glass-panel" style={{ borderRadius: '1rem', justifyContent: 'center' }}>
                    <span className="stat-title">Taxa de Conversão</span>
                    <span className="stat-value">{winRate}%</span>
                  </div>
                </div>

              </div>
              </div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Pipeline (Kanban)</h3>
              <button className="btn-secondary" onClick={exportToExcel} style={{ color: 'var(--primary-color)', borderColor: 'var(--primary-color)' }}>
                Exportar Histórico (Arquivados)
              </button>
            </div>
            <div className="kanban-board">
              {['Prospecção', 'Qualificação', 'Proposta', 'Negociação', 'Ganho', 'Perdido'].map(status => (
                <div key={status} className="kanban-column" style={status === 'Ganho' ? { borderTop: '4px solid var(--success)' } : status === 'Perdido' ? { borderTop: '4px solid var(--danger)' } : { borderTop: '4px solid var(--primary-color)' }}>
                  <h3 style={{ borderBottom: 'none' }}>{status}</h3>
                  {deals.filter(d => d.status === status && !d.archived).map(deal => (
                    <div 
                      key={deal.id} 
                      className="kanban-card" 
                      style={{ 
                        borderLeftColor: status === 'Ganho' ? 'var(--success)' : status === 'Perdido' ? 'var(--danger)' : 'var(--primary-color)',
                        cursor: status === 'Ganho' ? 'pointer' : 'default',
                        position: 'relative'
                      }}
                      onClick={() => { if(status === 'Ganho') handleOpenNfeModal(deal); }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <h4 style={{ color: 'var(--text-primary)', marginBottom: '0.25rem' }}>{deal.client}</h4>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{new Date(deal.date).toLocaleDateString('pt-BR')}</span>
                      </div>
                      <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}><strong>Telefone:</strong> {deal.phone || 'Não informado'}</p>
                      <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}><strong>Vendedor:</strong> {deal.salesperson || 'Não informado'}</p>
                      <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{deal.title}</p>
                      
                      {deal.products.length > 0 && (
                        <div style={{ background: 'rgba(0,0,0,0.03)', padding: '0.5rem', borderRadius: '0.25rem', fontSize: '0.75rem', marginBottom: '0.5rem' }}>
                          <span style={{ fontWeight: 'bold', display: 'block', marginBottom: '0.25rem' }}>Itens da Venda:</span>
                          {deal.products.map((p, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                              <span>{p.quantity}x {p.sku}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem' }}>
                        <span className="card-value" style={{ fontSize: '1rem', color: status === 'Ganho' ? 'var(--success)' : status === 'Perdido' ? 'var(--danger)' : 'var(--primary-hover)' }}>
                          R$ {Number(deal.value).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                        </span>
                        
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button 
                            className="btn-secondary" 
                            style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }} 
                            onClick={(e) => { e.stopPropagation(); setTrackingModal({ dealId: deal.id, msg: '' }); }}
                            title="Atualizar Rastreamento"
                          >
                            Rastreio
                          </button>
                        </div>
                      </div>
                      
                      {status !== 'Ganho' && status !== 'Perdido' && (
                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
                          <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', color: 'var(--danger)', border: '1px solid var(--danger)' }} onClick={() => markDealLost(deal.id)}>Perdido</button>
                          <button className="advance-btn" onClick={() => advanceDealStatus(deal.id, status)}>
                            Avançar
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{marginLeft: '4px'}}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                          </button>
                        </div>
                      )}
                      {(status === 'Ganho' || status === 'Perdido') && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                          <button className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.3rem' }} onClick={(e) => { e.stopPropagation(); archiveDeal(deal.id); }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>
                            Arquivar
                          </button>
                        </div>
                      )}
                      {status === 'Ganho' && (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', marginTop: '0.5rem' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--success)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                            Ganho (Saída registrada)
                          </span>
                          {deal.nfeEmitted && (
                            <span style={{ fontSize: '0.75rem', background: 'var(--success)', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '4px', marginTop: '0.25rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                              <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                              NF-e Emitida
                            </span>
                          )}
                          {!deal.nfeEmitted && (
                            <span style={{ fontSize: '0.7rem', color: 'var(--primary-color)', marginTop: '0.25rem', textDecoration: 'underline' }}>
                              Selecionar NF-e
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {deals.filter(d => d.status === status && !d.archived).length === 0 && (
                    <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1rem' }}>Vazio</p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </>
    )}

    {isDevManagerOpen && (
    <div className="modal-overlay" onClick={() => setIsDevManagerOpen(false)} style={{ zIndex: 1000 }}>
      <div className="modal-content glass-panel" onClick={e => e.stopPropagation()} style={{ width: '90%', maxWidth: '800px', padding: '1.5rem', borderRadius: '1rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="toolbar" style={{ marginBottom: '1.5rem', borderRadius: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, color: 'var(--text-primary)' }}>Controle de Serviços (Programação)</h2>
          <button className="btn-primary" onClick={() => setIsDevModalOpen(true)}>
            + Adicionar Serviço
          </button>
        </div>

        <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Descrição / Título</th>
                  <th>Valor</th>
                  <th>Vencimento</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {devServices.length > 0 ? (
                  devServices.map(svc => (
                    <tr key={svc.id}>
                      <td>{svc.title}</td>
                      <td style={{ fontWeight: 'bold' }}>R$ {Number(svc.value).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                      <td>{new Date(svc.dueDate).toLocaleDateString('pt-BR')}</td>
                      <td>
                        <span style={{ 
                          padding: '0.25rem 0.5rem', 
                          borderRadius: '4px', 
                          fontSize: '0.8rem',
                          background: svc.status === 'Pago' ? '#dcfce7' : '#fee2e2',
                          color: svc.status === 'Pago' ? '#166534' : '#991b1b'
                        }}>
                          {svc.status}
                        </span>
                      </td>
                      <td style={{ display: 'flex', gap: '0.5rem' }}>
                        {svc.status === 'Pendente' && (
                          <button className="btn-secondary" style={{ color: 'var(--success)', borderColor: 'var(--success)' }} onClick={() => handleUpdateDevStatus(svc.id, 'Pago')}>
                            Marcar Pago
                          </button>
                        )}
                        {svc.status === 'Pago' && (
                          <button className="btn-secondary" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => handleUpdateDevStatus(svc.id, 'Pendente')}>
                            Desfazer
                          </button>
                        )}
                        <button className="btn-secondary" onClick={() => deleteDevService(svc.id)}>Excluir</button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-secondary)' }}>Nenhum serviço registrado.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {isDevModalOpen && (
          <div className="modal-overlay" onClick={() => setIsDevModalOpen(false)} style={{ zIndex: 1100 }}>
            <div className="modal-content glass-panel" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px', background: 'var(--bg-card, #fff)' }}>
              <div className="modal-header">
                <h2>Novo Serviço (Programação)</h2>
                <button className="close-btn" onClick={() => setIsDevModalOpen(false)}>×</button>
              </div>
              <form onSubmit={handleAddDevService} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
                <div className="form-group">
                  <label>Título / Descrição</label>
                  <input type="text" required value={newDevService.title} onChange={e => setNewDevService({...newDevService, title: e.target.value})} placeholder="Ex: Criação do PDV Online" />
                </div>
                <div className="form-group">
                  <label>Valor (R$)</label>
                  <input type="number" step="0.01" min="0" required value={newDevService.value} onChange={e => setNewDevService({...newDevService, value: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Data de Vencimento</label>
                  <input type="date" required value={newDevService.dueDate} onChange={e => setNewDevService({...newDevService, dueDate: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select value={newDevService.status} onChange={e => setNewDevService({...newDevService, status: e.target.value})}>
                    <option value="Pendente">Pendente</option>
                    <option value="Pago">Pago</option>
                  </select>
                </div>
                <button type="submit" className="btn-primary" style={{ marginTop: '1rem' }}>Salvar Serviço</button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )}

        {activeTab === 'sistema' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Identidade Visual (Logo Própria) e Modos de Entrega / Retirada na Loja */}
            {isManager && (
              <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '12px' }}>
                <h3 style={{ margin: '0 0 0.3rem 0', color: '#0f172a' }}>Logo da Loja e Modo de Retirada / Entrega</h3>
                <p style={{ margin: '0 0 1rem 0', fontSize: '0.83rem', color: '#64748b' }}>
                  Personalize sua loja online (<strong>{activeCompanyRecord?.name || currentUser.company}</strong>) com a sua própria logo e defina se o cliente pode receber em casa e/ou apenas retirar no balcão.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.1rem', alignItems: 'start' }}>
                  {/* Logo Própria */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
                    <img
                      src={activeCompanyRecord?.logoUrl || logo}
                      alt="Logo da loja"
                      style={{ width: '68px', height: '68px', borderRadius: '12px', objectFit: 'cover', border: '1px solid #cbd5e1', background: '#ffffff' }}
                    />
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>Logo exibida na Loja Online</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '0.55rem' }}>PNG ou JPG quadrado (aparece no topo da vitrine e no app)</div>
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <label className="btn-primary" style={{ padding: '0.42rem 0.85rem', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-block' }}>
                          {isSavingStorePrefs ? 'Salvando...' : 'Enviar Logo da Loja'}
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => handleStoreLogoFileChange(e.target.files?.[0])}
                          />
                        </label>
                        {activeCompanyRecord?.logoUrl && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '0.42rem 0.75rem', fontSize: '0.78rem' }}
                            onClick={() => handleSaveStorePrefs({ logoUrl: '' })}
                          >
                            Restaurar Padrão
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Modos de Entrega vs Retirada na Loja */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>Modos de Recebimento na Loja Online</div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                      <input
                        type="checkbox"
                        checked={activeCompanyRecord?.allowDelivery !== false}
                        onChange={(e) => {
                          const nextDelivery = e.target.checked;
                          const nextPickup = !nextDelivery ? true : (activeCompanyRecord?.allowPickup !== false);
                          handleSaveStorePrefs({ allowDelivery: nextDelivery, allowPickup: nextPickup });
                        }}
                        style={{ width: '17px', height: '17px' }}
                      />
                      <span>Fazemos entrega em domicílio (Frete / Delivery)</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#15803d' }}>
                      <input
                        type="checkbox"
                        checked={activeCompanyRecord?.allowPickup !== false}
                        onChange={(e) => {
                          const nextPickup = e.target.checked;
                          const nextDelivery = !nextPickup ? true : (activeCompanyRecord?.allowDelivery !== false);
                          handleSaveStorePrefs({ allowPickup: nextPickup, allowDelivery: nextDelivery });
                        }}
                        style={{ width: '17px', height: '17px' }}
                      />
                      <span>Permitir Retirada na Loja (Grátis no balcão — funciona mesmo sem entrega!)</span>
                    </label>
                    <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.2rem' }}>
                      <input
                        type="text"
                        placeholder="Instruções de retirada (ex: Seg a Sáb, 08h às 18h no balcão)"
                        value={pickupInstructionsDraft || activeCompanyRecord?.pickupInstructions || ''}
                        onChange={(e) => setPickupInstructionsDraft(e.target.value)}
                        style={{ flex: 1, padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', background: '#ffffff' }}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isSavingStorePrefs}
                        style={{ padding: '0.45rem 0.8rem', fontSize: '0.78rem', fontWeight: 700 }}
                        onClick={async () => {
                          await handleSaveStorePrefs({ pickupInstructions: (pickupInstructionsDraft || activeCompanyRecord?.pickupInstructions || '').trim() });
                          alert('Instruções de retirada salvas!');
                        }}
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                </div>

                  <div style={{ marginTop: '1rem', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#9a3412' }}>E-mail Oficial da Empresa (Recebe Suporte e Cancelamentos)</div>
                        <div style={{ fontSize: '0.76rem', color: '#7c2d12' }}>
                          Todas as mensagens enviadas pelos clientes no Suporte da loja são encaminhadas diretamente para este e-mail.
                        </div>
                      </div>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, background: '#ffffff', color: '#c2410c', padding: '0.2rem 0.65rem', borderRadius: '999px', border: '1px solid #fdba74' }}>
                        Atual: {activeCompanyRecord?.supportEmail || activeCompanyRecord?.email || currentUser?.companyEmail || currentUser?.email || 'Não definido'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <input
                        type="email"
                        placeholder="Ex: atendimento@resendeautopecas.com.br ou seu e-mail"
                        value={storeSupportEmailDraft || activeCompanyRecord?.supportEmail || activeCompanyRecord?.email || ''}
                        onChange={e => setStoreSupportEmailDraft(e.target.value)}
                        style={{ flex: '1 1 240px', padding: '0.55rem 0.8rem', borderRadius: '8px', border: '1px solid #fdba74', background: '#ffffff', fontSize: '0.84rem' }}
                      />
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={isSavingStorePrefs}
                        style={{ padding: '0.5rem 1rem', fontSize: '0.82rem' }}
                        onClick={async () => {
                          const clean = (storeSupportEmailDraft || activeCompanyRecord?.supportEmail || activeCompanyRecord?.email || '').trim().toLowerCase();
                          if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
                            alert('Informe um endereço de e-mail válido da empresa.');
                            return;
                          }
                          await handleSaveStorePrefs({ supportEmail: clean, email: clean });
                          setStoreSupportEmailDraft(clean);
                          alert(`E-mail oficial da empresa salvo (${clean})! A partir de agora todos os chamados e cancelamentos da loja vão para este e-mail.`);
                        }}
                      >
                        Salvar E-mail da Empresa
                      </button>
                    </div>
                  </div>

                  {/* Calculadora de Frete por Distância (CEP -> km) */}
                {(() => {
                  const cfg = shippingCfgDraft || {
                    storeZip: activeCompanyRecord?.storeZip || '64000-020',
                    shippingBaseFee: activeCompanyRecord?.shippingBaseFee ?? 6,
                    shippingPricePerKm: activeCompanyRecord?.shippingPricePerKm ?? 1.5,
                    shippingMaxKm: activeCompanyRecord?.shippingMaxKm ?? 30,
                    freeShippingAbove: activeCompanyRecord?.freeShippingAbove ?? 250,
                  };
                  const sample5km = Number(cfg.shippingBaseFee || 0) + 5 * Number(cfg.shippingPricePerKm || 0);
                  return (
                    <div style={{ marginTop: '1rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>Calculadora de Frete por Distância (CEP → Km)</div>
                          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                            Quando o cliente digitar o CEP dele na loja, o servidor calcula a quilometragem real até o CEP da loja e aplica a sua tabela automaticamente.
                          </div>
                        </div>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, background: '#fff7ed', color: '#c2410c', padding: '0.25rem 0.65rem', borderRadius: '999px', border: '1px solid #fed7aa' }}>
                          Exemplo 5 km: R$ {sample5km.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.76rem' }}>CEP da Loja</label>
                          <input type="text" maxLength={9} placeholder="64000-020" value={cfg.storeZip} onChange={e => setShippingCfgDraft({ ...cfg, storeZip: e.target.value })} style={{ background: '#fff' }} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.76rem' }}>Taxa Base (R$)</label>
                          <input type="number" step="0.50" min="0" value={cfg.shippingBaseFee} onChange={e => setShippingCfgDraft({ ...cfg, shippingBaseFee: Number(e.target.value) })} style={{ background: '#fff' }} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.76rem' }}>Valor por Km (R$)</label>
                          <input type="number" step="0.10" min="0" value={cfg.shippingPricePerKm} onChange={e => setShippingCfgDraft({ ...cfg, shippingPricePerKm: Number(e.target.value) })} style={{ background: '#fff' }} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.76rem' }}>Raio Máximo (km)</label>
                          <input type="number" min="1" value={cfg.shippingMaxKm} onChange={e => setShippingCfgDraft({ ...cfg, shippingMaxKm: Number(e.target.value) })} style={{ background: '#fff' }} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.76rem' }}>Grátis acima de (R$)</label>
                          <input type="number" step="1" min="0" value={cfg.freeShippingAbove} onChange={e => setShippingCfgDraft({ ...cfg, freeShippingAbove: Number(e.target.value) })} style={{ background: '#fff' }} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isSavingStorePrefs}
                          style={{ padding: '0.5rem 1.05rem', fontSize: '0.82rem' }}
                          onClick={async () => {
                            await handleSaveStorePrefs({
                              storeZip: String(cfg.storeZip || '').trim(),
                              shippingBaseFee: Number(cfg.shippingBaseFee || 0),
                              shippingPricePerKm: Number(cfg.shippingPricePerKm || 0),
                              shippingMaxKm: Number(cfg.shippingMaxKm || 30),
                              freeShippingAbove: Number(cfg.freeShippingAbove || 0),
                            });
                            setShippingCfgDraft(null);
                            alert('Tabela de frete por distância salva! A calculadora da loja já está usando os novos valores.');
                          }}
                        >
                          Salvar Tabela de Frete
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Painel de Equipe e Membros */}
            {isAdmin && (
              <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.9rem' }}>
                  <div>
                    <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Equipe, Cargos e Aprovações</h3>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      Veja todos os vendedores e gestores de <strong>{currentUser.company}</strong> e defina quem é <strong>Vendedor</strong>, <strong>Subadministrador</strong> ou <strong>Administrador</strong>.
                    </p>
                  </div>
                  {pendingApprovals.length > 0 && (
                    <span style={{ background: '#fee2e2', color: '#991b1b', padding: '0.25rem 0.7rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700 }}>
                      {pendingApprovals.length} pendente(s)
                    </span>
                  )}
                </div>

                {/* Legenda clara das permissões por cargo */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem', marginBottom: '1rem', fontSize: '0.75rem' }}>
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.6rem 0.75rem' }}>
                    <strong style={{ color: '#334155' }}>Vendedor:</strong> <span style={{ color: '#64748b' }}>Produtos, Estoque, Movimentações, Compras, Vendas/CRM, Pedidos e Chat.</span>
                  </div>
                  <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '0.6rem 0.75rem' }}>
                    <strong style={{ color: '#1d4ed8' }}>Subadministrador:</strong> <span style={{ color: '#3b82f6' }}>Tudo do Vendedor + Relatórios, Curva ABC, Exportação Excel/PDF e links da loja.</span>
                  </div>
                  <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '0.6rem 0.75rem' }}>
                    <strong style={{ color: '#c2410c' }}>Administrador:</strong> <span style={{ color: '#9a3412' }}>Controle total: Relatórios, Equipe/Cargos, Planos, Links e Troca de e-mail de clientes.</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {teamUsers.map(member => {
                    const isSelf = (member.email || member.id).toLowerCase() === (currentUser.email || '').toLowerCase();
                    const isPending = member.approved === false;
                    const memberRole = member.role || 'Vendedor';
                    const roleBadgeStyle = memberRole === 'Administrador'
                      ? { background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' }
                      : memberRole === 'Subadministrador'
                        ? { background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }
                        : { background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0' };
                    return (
                      <div
                        key={member.id}
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          padding: '0.9rem 1rem',
                          borderRadius: '12px',
                          background: isPending ? '#fff7ed' : '#f8fafc',
                          border: `1px solid ${isPending ? 'rgba(255,146,28,0.4)' : '#e2e8f0'}`,
                        }}
                      >
                        <div style={{ minWidth: '180px', flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#111827', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span>{member.name}</span>
                            <span style={{ fontSize: '0.69rem', padding: '0.12rem 0.5rem', borderRadius: '999px', fontWeight: 700, ...roleBadgeStyle }}>
                              {memberRole}
                            </span>
                            {isSelf && <span style={{ fontSize: '0.7rem', background: '#e0f2fe', color: '#0369a1', padding: '0.1rem 0.45rem', borderRadius: '999px' }}>Você</span>}
                            {isPending ? (
                              <span style={{ fontSize: '0.7rem', background: '#ffedd5', color: '#c2410c', padding: '0.1rem 0.5rem', borderRadius: '999px', fontWeight: 700 }}>Aguardando Aprovação</span>
                            ) : (
                              <span style={{ fontSize: '0.7rem', background: '#dcfce7', color: '#166534', padding: '0.1rem 0.5rem', borderRadius: '999px', fontWeight: 700 }}>Ativo</span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                            {member.email} {member.phone ? `• ${member.phone}` : ''}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          {!isSelf && (
                            <select
                              value={memberRole}
                              onChange={e => handleChangeMemberRole(member.id, e.target.value)}
                              style={{ padding: '0.4rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.8rem', fontWeight: 600 }}
                            >
                              <option value="Vendedor">Vendedor</option>
                              <option value="Subadministrador">Subadministrador</option>
                              <option value="Administrador">Administrador</option>
                            </select>
                          )}
                          {isPending ? (
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: '0.42rem 0.85rem', fontSize: '0.8rem', borderRadius: '8px' }}
                              onClick={() => handleApproveMember(member.id, true)}
                            >
                              Aprovar
                            </button>
                          ) : (
                            !isSelf && (
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '0.42rem 0.75rem', fontSize: '0.78rem', borderRadius: '8px' }}
                                onClick={() => handleApproveMember(member.id, false)}
                              >
                                Suspender
                              </button>
                            )
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn-danger"
                              style={{ padding: '0.42rem 0.75rem', fontSize: '0.78rem', borderRadius: '8px' }}
                              onClick={() => handleRemoveMember(member.id)}
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {teamUsers.length === 0 && (
                    <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Nenhum outro membro cadastrado nesta empresa.</div>
                  )}
                </div>
              </div>
            )}

            {/* Links Exclusivos & Subdomínio da Loja — exclusivo Administrador */}
            {isAdmin && (() => {
              const currentSlug = effectiveCompanySlug || 'minha-loja';
              const storeDirectUrl = `https://${currentSlug}.geste.app.br`;
              const teamDirectUrl = `https://adm.geste.app.br/?empresa=${currentSlug}`;
              const customSubdomain = `${currentSlug}.geste.app.br`;
              return (
                <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.85rem' }}>
                    <div>
                      <h3 style={{ margin: 0, color: '#0f172a', fontSize: '1.05rem', fontWeight: 800 }}>
                        Links Exclusivos e Subdomínio da Sua Loja
                      </h3>
                      <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                        Compartilhe seu link no Instagram/WhatsApp para seus clientes entrarem direto na <strong>{currentUser.company}</strong> sem ver outras lojas — e o link exclusivo da sua equipe para novos vendedores.
                      </p>
                    </div>
                    {copiedLinkMsg && (
                      <span style={{ background: '#dcfce7', color: '#166534', padding: '0.28rem 0.7rem', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 700 }}>
                        {copiedLinkMsg}
                      </span>
                    )}
                  </div>

                  <form onSubmit={handleSaveCompanySlug} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', flex: '1 1 240px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden' }}>
                      <input
                        type="text"
                        value={storeSlugDraft}
                        onChange={e => setStoreSlugDraft(slugifyStoreName(e.target.value))}
                        placeholder="ex: minha-loja"
                        style={{ flex: 1, border: 'none', background: 'transparent', padding: '0.6rem 0.85rem', fontSize: '0.88rem', fontWeight: 700, color: '#0f172a', outline: 'none' }}
                      />
                      <span style={{ padding: '0.6rem 0.8rem', background: '#f1f5f9', borderLeft: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                        .geste.app.br
                      </span>
                    </div>
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={isSavingSlug}
                      style={{ padding: '0.6rem 1.1rem', fontSize: '0.82rem', borderRadius: '10px', flexShrink: 0 }}
                    >
                      {isSavingSlug ? 'Salvando...' : 'Salvar Endereço'}
                    </button>
                  </form>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
                    <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#c2410c' }}>
                        Link da Loja Online (Bio do Instagram / Clientes)
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', wordBreak: 'break-all', margin: '0.35rem 0 0.65rem' }}>
                        {storeDirectUrl}
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '0.4rem 0.85rem', fontSize: '0.76rem', borderRadius: '8px' }}
                          onClick={() => handleCopyExclusiveLink(storeDirectUrl, 'Link da Loja')}
                        >
                          Copiar Link da Loja
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '0.4rem 0.8rem', fontSize: '0.76rem', borderRadius: '8px', background: '#ffffff' }}
                          onClick={() => window.open(storeDirectUrl, '_blank')}
                        >
                          Abrir Loja
                        </button>
                      </div>
                    </div>

                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#475569' }}>
                        Link Exclusivo da Equipe (Cadastro de Vendedores)
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', wordBreak: 'break-all', margin: '0.35rem 0 0.65rem' }}>
                        {teamDirectUrl}
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '0.4rem 0.85rem', fontSize: '0.76rem', borderRadius: '8px', background: '#ffffff' }}
                          onClick={() => handleCopyExclusiveLink(teamDirectUrl, 'Link da Equipe')}
                        >
                          Copiar Link da Equipe
                        </button>
                        <span style={{ fontSize: '0.71rem', color: '#64748b' }}>
                          Subdomínio pronto: <strong>{customSubdomain}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Recebimentos & Conta Bancária da Loja (Mercado Pago Multi-Tenant) — exclusivo Administrador */}
            {isAdmin && (() => {
              const isConnected = !!tenantCompanyRecord?.mpConfigured;
              const isSandbox = !!tenantCompanyRecord?.mpIsSandbox;
              const holderName = tenantCompanyRecord?.mpAccountHolder || '';
              const tokenHint = tenantCompanyRecord?.mpTokenHint || '';
              const savedPk = tenantCompanyRecord?.mpPublicKey || '';
              const updatedAtLabel = tenantCompanyRecord?.mpUpdatedAt
                ? new Date(tenantCompanyRecord.mpUpdatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
                : '';

              return (
                <div className="glass-panel" style={{ padding: '1.35rem 1.5rem', borderRadius: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.65rem', marginBottom: '0.9rem' }}>
                    <div>
                      <h3 style={{ margin: 0, color: '#0f172a', fontSize: '1.05rem', fontWeight: 800 }}>
                        Recebimentos e Conta Bancária da Loja (PIX e Cartão)
                      </h3>
                      <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                        Conecte a conta Mercado Pago da <strong>{currentUser.company}</strong> para receber o valor das vendas da sua loja online diretamente na sua própria conta, sem mexer em código.
                      </p>
                    </div>
                    <span
                      style={{
                        background: isConnected ? (isSandbox ? '#fef3c7' : '#dcfce7') : '#f1f5f9',
                        color: isConnected ? (isSandbox ? '#92400e' : '#166534') : '#475569',
                        border: `1px solid ${isConnected ? (isSandbox ? '#fde68a' : '#bbf7d0') : '#e2e8f0'}`,
                        padding: '0.3rem 0.75rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {isConnected
                        ? (isSandbox ? 'Conta Própria (Modo Teste)' : 'Conta Própria Conectada')
                        : 'Conta Padrão da Plataforma'}
                    </span>
                  </div>

                  {isConnected && (
                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                      <div style={{ fontSize: '0.8rem', color: '#14532d', lineHeight: 1.55 }}>
                        <div><strong>Titular validado:</strong> {holderName || 'Conta Mercado Pago'}</div>
                        <div style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: '#166534' }}>
                          Access Token no cofre: <strong>{tokenHint || 'Protegido (AES-256)'}</strong>
                        </div>
                        {savedPk && (
                          <div style={{ fontFamily: 'monospace', fontSize: '0.73rem', color: '#166534', wordBreak: 'break-all' }}>
                            Public Key ativa: {savedPk}
                          </div>
                        )}
                        {updatedAtLabel && (
                          <div style={{ fontSize: '0.72rem', color: '#15803d', marginTop: '0.15rem' }}>
                            Última atualização: {updatedAtLabel}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isSavingStorePay}
                        onClick={handleRemoveStorePaymentConfig}
                        style={{
                          padding: '0.45rem 0.85rem',
                          borderRadius: '8px',
                          border: '1px solid #fecaca',
                          background: '#ffffff',
                          color: '#b91c1c',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Desconectar Conta
                      </button>
                    </div>
                  )}

                  {storePayFeedback && (
                    <div
                      style={{
                        marginBottom: '0.9rem',
                        padding: '0.7rem 0.9rem',
                        borderRadius: '10px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        background: storePayFeedback.type === 'success' ? '#dcfce7' : '#fef2f2',
                        color: storePayFeedback.type === 'success' ? '#166534' : '#b91c1c',
                        border: `1px solid ${storePayFeedback.type === 'success' ? '#bbf7d0' : '#fecaca'}`
                      }}
                    >
                      {storePayFeedback.text}
                    </div>
                  )}

                  <div style={{ marginBottom: '0.95rem' }}>
                    <button
                      type="button"
                      onClick={() => setShowMpGuide(prev => !prev)}
                      style={{
                        background: '#fff7ed',
                        border: '1px solid #fed7aa',
                        color: '#c2410c',
                        borderRadius: '8px',
                        padding: '0.42rem 0.8rem',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {showMpGuide ? 'Ocultar passo a passo' : 'Como obter minhas chaves no Mercado Pago?'}
                    </button>
                    {showMpGuide && (
                      <ol style={{ margin: '0.65rem 0 0', padding: '0.8rem 1rem 0.8rem 1.85rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '0.78rem', color: '#334155', lineHeight: 1.6 }}>
                        <li>
                          Acesse{' '}
                          <a href="https://www.mercadopago.com.br/developers/panel/app" target="_blank" rel="noreferrer" style={{ color: '#c2410c', fontWeight: 700 }}>
                            mercadopago.com.br/developers/panel/app
                          </a>{' '}
                          com a conta bancária/Mercado Pago da sua empresa.
                        </li>
                        <li>Clique em <strong>Criar aplicação</strong> (escolha <em>Pagamentos online → Checkout Transparente</em>) e ative as <strong>Credenciais de Produção</strong>.</li>
                        <li>Copie a <strong>Public Key</strong> e o <strong>Access Token</strong> (ambos começam com <code>APP_USR-...</code>), cole nos campos abaixo e clique em <strong>Validar e Salvar Conta</strong>.</li>
                      </ol>
                    )}
                  </div>

                  <form onSubmit={handleSaveStorePaymentConfig} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                          Public Key de Produção (Mercado Pago)
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                          value={storePayPublicKey}
                          onChange={e => setStorePayPublicKey(e.target.value)}
                          style={{ width: '100%', padding: '0.6rem 0.8rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.82rem', fontFamily: 'monospace', color: '#0f172a', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                          Access Token de Produção {isConnected ? '(digite novamente para atualizar)' : '(cofre criptografado)'}
                        </label>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <input
                            type={showStorePayToken ? 'text' : 'password'}
                            required
                            placeholder="APP_USR-0000000000000000-000000-..."
                            value={storePayAccessToken}
                            onChange={e => setStorePayAccessToken(e.target.value)}
                            style={{ flex: 1, minWidth: 0, padding: '0.6rem 0.8rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.82rem', fontFamily: 'monospace', color: '#0f172a' }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowStorePayToken(prev => !prev)}
                            style={{ padding: '0 0.7rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                          >
                            {showStorePayToken ? 'Ocultar' : 'Ver'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem', marginTop: '0.15rem' }}>
                      <span style={{ fontSize: '0.73rem', color: '#64748b' }}>
                        Segurança: seu Access Token é validado ao vivo e salvo com criptografia <strong>AES-256-GCM</strong> em cofre privado no servidor (invisível para clientes e vendedores).
                      </span>
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={isSavingStorePay}
                        style={{ padding: '0.6rem 1.2rem', fontSize: '0.82rem', borderRadius: '10px', flexShrink: 0 }}
                      >
                        {isSavingStorePay ? 'Validando no Mercado Pago...' : (isConnected ? 'Atualizar Conta Bancária' : 'Validar e Salvar Conta')}
                      </button>
                    </div>
                  </form>
                </div>
              );
            })()}

          <div className="glass-panel" style={{ padding: '1.35rem', borderRadius: '1rem', minHeight: '560px' }}>
            {(() => {
              const s = sistemaSearch.trim().toLowerCase();
              const myCnpjDigits = String(currentUser?.companyCnpj || currentUser?.cnpj || '').replace(/\D/g, '');
              const belongsToMyCompany = (rawCnpj) => {
                const d = String(rawCnpj || '').replace(/\D/g, '');
                if (!myCnpjDigits) return true;
                return d === myCnpjDigits;
              };

              const extractMonthKey = (rawDate) => {
                if (!rawDate) return '';
                const str = String(rawDate).trim();
                if (/^\d{4}-\d{2}/.test(str)) return str.slice(0, 7);
                const parsed = new Date(str);
                if (Number.isNaN(parsed.getTime())) return '';
                return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
              };
              const formatMonthLabel = (ym) => {
                const [yr, mo] = ym.split('-');
                const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
                return `${names[Number(mo) - 1] || mo}/${yr}`;
              };
              const matchesMonth = (rawDate) => {
                if (sistemaMonthFilter === 'ALL') return true;
                return extractMonthKey(rawDate) === sistemaMonthFilter;
              };

              // 1. Clientes EXCLUSIVOS desta empresa
              const customerMap = new Map();
              customers
                .filter(c => !c.cnpj || belongsToMyCompany(c.cnpj))
                .forEach(c => {
                  const emailKey = (c.email || '').trim().toLowerCase();
                  const phoneDigits = String(c.phone || '').replace(/\D/g, '');
                  const cpfKey = String(c.cpfMasked || c.cpf || '').replace(/\D/g, '');
                  const dedupKey = emailKey || (phoneDigits.length >= 8 ? `tel:${phoneDigits}` : '') || (cpfKey ? `cpf:${cpfKey}` : '') || c.uid || c.id;
                  const prev = customerMap.get(dedupKey) || {};
                  customerMap.set(dedupKey, {
                    ...prev,
                    ...c,
                    id: c.uid || c.id || prev.id,
                    uid: c.uid || c.id || prev.uid || '',
                    name: c.name || prev.name || 'Cliente sem nome',
                    email: emailKey || prev.email || '',
                    _recordType: 'cliente',
                    _origin: 'firebase',
                    _dateRef: c.lastLoginAt || c.updatedAt || c.createdAt || '',
                  });
                });

              const allCustomersRecords = Array.from(customerMap.values()).map(c => {
                const customerOrdersCount = deals.filter(d =>
                  belongsToMyCompany(d.companyCnpj) && (
                    (c.uid && d.customerUid === c.uid) ||
                    (c.email && (d.customerEmail || '').toLowerCase() === c.email.toLowerCase()) ||
                    (c.name && (d.client || '').toLowerCase() === c.name.toLowerCase())
                  )
                ).length;
                return { ...c, _ordersCount: customerOrdersCount };
              }).sort((a, b) => new Date(b._dateRef || 0).getTime() - new Date(a._dateRef || 0).getTime());

              // 2. Vendas / Pedidos EXCLUSIVOS desta empresa (Kanban de Vendas + Loja)
              const allDealRecords = deals
                .filter(d => belongsToMyCompany(d.companyCnpj))
                .map(d => ({ ...d, _recordType: 'pedido', _origin: 'firebase', _dateRef: d.date || d.createdAt || '' }))
                .sort((a, b) => new Date(b._dateRef || 0).getTime() - new Date(a._dateRef || 0).getTime());

              // 3. Compras EXCLUSIVAS desta empresa (Kanban de Compras / Reposição)
              const allPurchaseRecords = (orders || [])
                .filter(o => !o.companyCnpj || belongsToMyCompany(o.companyCnpj))
                .map(o => ({ ...o, _recordType: 'compra', _origin: 'firebase', _dateRef: o.issueDate || o.date || '' }))
                .sort((a, b) => new Date(b._dateRef || 0).getTime() - new Date(a._dateRef || 0).getTime());

              // 4. Ordens de Serviço EXCLUSIVAS desta empresa
              const allServiceRecords = (serviceOrders || [])
                .filter(os => !os.companyCnpj || belongsToMyCompany(os.companyCnpj))
                .map(os => ({ ...os, _recordType: 'servico', _origin: 'firebase', _dateRef: os.scheduledDate || os.createdAt || '' }))
                .sort((a, b) => new Date(b.createdAt || b.scheduledDate || 0).getTime() - new Date(a.createdAt || a.scheduledDate || 0).getTime());

              // Gera lista de meses disponíveis (últimos 12 meses + meses com registros)
              const monthSet = new Set();
              const nowRef = new Date();
              for (let i = 0; i < 12; i++) {
                const d = new Date(nowRef.getFullYear(), nowRef.getMonth() - i, 1);
                monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
              }
              [...allCustomersRecords, ...allDealRecords, ...allPurchaseRecords, ...allServiceRecords].forEach(r => {
                const mk = extractMonthKey(r._dateRef);
                if (mk) monthSet.add(mk);
              });
              const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

              const matchCustomer = (c) => {
                if (!matchesMonth(c._dateRef)) return false;
                if (!s) return true;
                return (
                  (c.name && c.name.toLowerCase().includes(s)) ||
                  (c.email && c.email.toLowerCase().includes(s)) ||
                  (c.cpf && String(c.cpf).toLowerCase().includes(s)) ||
                  (c.cpfMasked && String(c.cpfMasked).toLowerCase().includes(s)) ||
                  (c.phone && String(c.phone).toLowerCase().includes(s))
                );
              };

              const matchDeal = (d) => {
                if (!matchesMonth(d._dateRef)) return false;
                if (!s) return true;
                return (
                  (d.client && d.client.toLowerCase().includes(s)) ||
                  (d.customerEmail && d.customerEmail.toLowerCase().includes(s)) ||
                  (d.email && d.email.toLowerCase().includes(s)) ||
                  (d.cpf && String(d.cpf).toLowerCase().includes(s)) ||
                  (d.customerCpf && String(d.customerCpf).toLowerCase().includes(s)) ||
                  (d.id && d.id.toLowerCase().includes(s)) ||
                  (d.status && d.status.toLowerCase().includes(s)) ||
                  (d.products && typeof d.products === 'string' && d.products.toLowerCase().includes(s)) ||
                  (Array.isArray(d.products) && d.products.some(p => (p.name || '').toLowerCase().includes(s) || (p.sku || '').toLowerCase().includes(s)))
                );
              };

              const matchPurchase = (o) => {
                if (!matchesMonth(o._dateRef)) return false;
                if (!s) return true;
                return (
                  (o.supplier && o.supplier.toLowerCase().includes(s)) ||
                  (o.document && String(o.document).toLowerCase().includes(s)) ||
                  (o.status && o.status.toLowerCase().includes(s)) ||
                  (o.cnpj && String(o.cnpj).toLowerCase().includes(s)) ||
                  (Array.isArray(o.products) && o.products.some(p => (p.name || '').toLowerCase().includes(s) || (p.sku || '').toLowerCase().includes(s)))
                );
              };

              const matchService = (os) => {
                if (!matchesMonth(os._dateRef)) return false;
                if (!s) return true;
                return (
                  (os.customerName && os.customerName.toLowerCase().includes(s)) ||
                  (os.osNumber && os.osNumber.toLowerCase().includes(s)) ||
                  (os.queueTicket && os.queueTicket.toLowerCase().includes(s)) ||
                  (os.serviceName && os.serviceName.toLowerCase().includes(s)) ||
                  (os.productName && os.productName.toLowerCase().includes(s)) ||
                  (os.unitName && os.unitName.toLowerCase().includes(s)) ||
                  (os.serviceReport && os.serviceReport.toLowerCase().includes(s)) ||
                  (os.status && os.status.toLowerCase().includes(s))
                );
              };

              const filteredCustomers = allCustomersRecords.filter(matchCustomer);
              const filteredDeals = allDealRecords.filter(matchDeal);
              const filteredPurchases = allPurchaseRecords.filter(matchPurchase);
              const filteredServices = allServiceRecords.filter(matchService);

              const sumVendasPeriodo = filteredDeals
                .filter(d => d.status !== 'Perdido' && d.status !== 'Cancelado')
                .reduce((acc, d) => acc + Number(d.value || d.total || 0), 0);
              const sumComprasPeriodo = filteredPurchases.reduce((acc, o) => acc + Number(o.totalValue || o.total || 0), 0);
              const sumServicosPeriodo = filteredServices
                .filter(os => os.status !== 'Cancelada')
                .reduce((acc, os) => acc + Number(os.totalValue || 0), 0);

              const displayRecords =
                sistemaFilter === 'clientes'
                  ? filteredCustomers
                  : sistemaFilter === 'pedidos'
                    ? filteredDeals
                    : sistemaFilter === 'compras'
                      ? filteredPurchases
                      : sistemaFilter === 'servicos'
                        ? filteredServices
                        : [...filteredCustomers, ...filteredDeals, ...filteredPurchases, ...filteredServices];

              const handleExportLibraryExcel = () => {
                const periodTag = sistemaMonthFilter === 'ALL' ? 'completo' : sistemaMonthFilter;
                exportMultipleSheetsToExcel({
                  'Vendas e Pedidos': filteredDeals.map(d => ({
                    Data: d._dateRef ? new Date(d._dateRef).toLocaleDateString('pt-BR') : '',
                    Protocolo: `#${String(d.id || '').slice(-6)}`,
                    Cliente: d.client || '',
                    Status: d.status || '',
                    Entrega: d.shippingStatus || 'Aguardando',
                    Valor_RS: Number(d.value || d.total || 0),
                    Itens: Array.isArray(d.products) ? d.products.map(p => `${p.quantity}x ${p.name}`).join(' | ') : String(d.products || ''),
                  })),
                  'Compras Fornecedores': filteredPurchases.map(o => ({
                    Data: o._dateRef ? new Date(o._dateRef).toLocaleDateString('pt-BR') : '',
                    Fornecedor: o.supplier || '',
                    Documento_NF: o.document || '',
                    Status_Kanban: o.status || '',
                    Valor_Total_RS: Number(o.totalValue || 0),
                    Produtos: Array.isArray(o.products) ? o.products.map(p => `${p.quantity}x ${p.name}`).join(' | ') : '',
                  })),
                  'Ordens de Servico': filteredServices.map(os => ({
                    OS: os.osNumber || '',
                    Senha: os.queueTicket || '',
                    Data: os.scheduledDate || '',
                    Horario: os.scheduledTime || '',
                    Unidade: os.unitName || '',
                    Cliente: os.customerName || '',
                    Servico: os.serviceName || '',
                    Material: os.productName || '',
                    O_que_foi_feito: os.serviceReport || '',
                    Status: os.status || '',
                    Avaliacao: os.rating ? `${os.rating}/5` : '',
                    Valor_RS: Number(os.totalValue || 0),
                  })),
                  'Clientes': filteredCustomers.map(c => ({
                    Nome: c.name || '',
                    Email: c.email || '',
                    WhatsApp: c.phoneMasked || c.phone || '',
                    CPF: maskCpfDisplay(c.cpfMasked || c.cpf),
                    Compras: c._ordersCount || 0,
                  })),
                }, `biblioteca_geste_${periodTag}`);
              };

              return (
                <>
                  <div style={{ marginBottom: '1.15rem', textAlign: 'center' }}>
                    <h3 style={{ margin: '0 0 0.3rem 0', color: '#0f172a', fontSize: '1.08rem', fontWeight: 800 }}>
                      Biblioteca de Registros: Clientes, Vendas, Compras e Serviços
                    </h3>
                    <p style={{ margin: '0 0 0.9rem 0', fontSize: '0.8rem', color: '#64748b' }}>
                      Histórico completo e filtrado por mês de tudo o que aconteceu na sua empresa — clientes, vendas, compras (Kanban) e serviços finalizados.
                    </p>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'center', alignItems: 'center', maxWidth: '820px', margin: '0 auto' }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          flex: '1 1 280px',
                          height: '42px',
                          padding: '0 0.9rem',
                          borderRadius: '12px',
                          border: '1px solid #cbd5e1',
                          background: '#f8fafc',
                          boxSizing: 'border-box',
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '16px', height: '16px', flexShrink: 0 }}>
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <input
                          type="text"
                          placeholder="Buscar cliente, fornecedor, nº OS, produto ou serviço..."
                          value={sistemaSearch}
                          onChange={e => setSistemaSearch(e.target.value)}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            height: '100%',
                            border: 'none',
                            background: 'transparent',
                            color: '#0f172a',
                            outline: 'none',
                            fontSize: '0.86rem',
                            padding: 0,
                            margin: 0,
                            boxShadow: 'none',
                          }}
                        />
                      </div>

                      <select
                        value={sistemaMonthFilter}
                        onChange={e => setSistemaMonthFilter(e.target.value)}
                        style={{
                          height: '42px',
                          padding: '0 0.85rem',
                          borderRadius: '12px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#0f172a',
                          fontWeight: 700,
                          fontSize: '0.83rem',
                          cursor: 'pointer',
                        }}
                      >
                        <option value="ALL">Todos os meses</option>
                        {availableMonths.map(ym => (
                          <option key={ym} value={ym}>{formatMonthLabel(ym)}</option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={handleExportLibraryExcel}
                        className="btn-secondary"
                        style={{ height: '42px', padding: '0 0.95rem', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 700 }}
                      >
                        Exportar Excel (.xlsx)
                      </button>
                    </div>
                  </div>

                  {/* Resumo Financeiro do Período Selecionado */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.75rem', marginBottom: '1.15rem' }}>
                    <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '12px', padding: '0.75rem 0.95rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#9a3412' }}>Vendas ({filteredDeals.length})</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#c2410c', marginTop: '0.15rem' }}>
                        R$ {sumVendasPeriodo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                    <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '12px', padding: '0.75rem 0.95rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#5b21b6' }}>Compras ({filteredPurchases.length})</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#6d28d9', marginTop: '0.15rem' }}>
                        R$ {sumComprasPeriodo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '0.75rem 0.95rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#166534' }}>Serviços / OS ({filteredServices.length})</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#15803d', marginTop: '0.15rem' }}>
                        R$ {sumServicosPeriodo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>

                  {/* Abas de filtro da biblioteca */}
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
                    {[
                      { id: 'todos', label: 'Todos', count: filteredCustomers.length + filteredDeals.length + filteredPurchases.length + filteredServices.length },
                      { id: 'clientes', label: 'Clientes', count: filteredCustomers.length },
                      { id: 'pedidos', label: 'Vendas e Pedidos', count: filteredDeals.length },
                      { id: 'compras', label: 'Compras', count: filteredPurchases.length },
                      { id: 'servicos', label: 'Serviços', count: filteredServices.length },
                    ].map((tab) => {
                      const active = sistemaFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSistemaFilter(tab.id)}
                          style={{
                            padding: '0.45rem 0.95rem',
                            borderRadius: '999px',
                            border: active ? 'none' : '1px solid #e2e8f0',
                            background: active ? '#FF921C' : '#ffffff',
                            color: active ? '#ffffff' : '#475569',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                          }}
                        >
                          <span>{tab.label}</span>
                          <span style={{ background: active ? 'rgba(255,255,255,0.28)' : '#f1f5f9', color: active ? '#ffffff' : '#334155', fontSize: '0.7rem', padding: '1px 7px', borderRadius: '999px' }}>
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '1.25rem' }}>
                    {displayRecords.length === 0 ? (
                      <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3.5rem 1rem', color: '#64748b' }}>
                        <h4 style={{ margin: '0 0 0.4rem 0', color: '#334155' }}>Nenhum registro encontrado</h4>
                        <p style={{ margin: 0, fontSize: '0.85rem' }}>
                          {s || sistemaMonthFilter !== 'ALL'
                            ? 'Nenhum registro encontrado para o filtro/mês selecionado.'
                            : 'Assim que clientes, vendas, compras ou serviços forem registrados nesta empresa, eles aparecerão aqui automaticamente.'}
                        </p>
                      </div>
                    ) : (
                      displayRecords.map((rec, idx) => {
                        if (rec._recordType === 'cliente') {
                          return (
                            <div key={`cli-${rec.id || idx}`} className="glass-panel" style={{ padding: '1.25rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderLeft: '4px solid #2563eb' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#0f172a', wordBreak: 'break-word' }}>{rec.name}</div>
                                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                                    {rec.lastLoginAt
                                      ? `Último acesso: ${new Date(rec.lastLoginAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                                      : rec.createdAt
                                        ? `Cadastro: ${new Date(rec.createdAt).toLocaleDateString('pt-BR')}`
                                        : 'Cadastro na loja'}
                                  </div>
                                </div>
                                <span style={{ fontSize: '0.7rem', fontWeight: 700, background: rec._ordersCount > 0 ? '#dcfce7' : '#eff6ff', color: rec._ordersCount > 0 ? '#166534' : '#1d4ed8', padding: '3px 8px', borderRadius: '999px', flexShrink: 0 }}>
                                  {rec._ordersCount > 0 ? `${rec._ordersCount} compra(s)` : 'Cadastro Loja'}
                                </span>
                              </div>

                              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '0.85rem', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.83rem', flex: 1 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                                  <span style={{ color: '#64748b' }}>E-mail:</span>
                                  <strong style={{ color: '#0f172a', textAlign: 'right', wordBreak: 'break-all' }}>{rec.email || 'Não informado'}</strong>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                                  <span style={{ color: '#64748b' }}>CPF:</span>
                                  <strong style={{ color: '#0f172a' }}>{maskCpfDisplay(rec.cpfMasked || rec.cpf)}</strong>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                                  <span style={{ color: '#64748b' }}>WhatsApp:</span>
                                  <strong style={{ color: '#0f172a' }}>{rec.phoneMasked || rec.phone || 'Não informado'}</strong>
                                </div>
                                {rec.piiSealed && (
                                  <div style={{ fontSize: '0.7rem', color: '#166534', fontWeight: 700, marginTop: '0.1rem' }}>
                                    Protegido no Cofre AES-256
                                  </div>
                                )}
                              </div>

                              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ flex: 1, padding: '0.48rem 0.6rem', fontSize: '0.78rem' }}
                                  onClick={() => {
                                    if (rec.phone) {
                                      window.open(`https://wa.me/55${String(rec.phone).replace(/\D/g, '')}`, '_blank');
                                    } else alert('Telefone não informado');
                                  }}
                                >
                                  WhatsApp
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  style={{ flex: 1, padding: '0.48rem 0.6rem', fontSize: '0.78rem' }}
                                  onClick={() => setSystemDetailsModal({ ...rec, client: rec.name })}
                                >
                                  Detalhes
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => setEmailChangeModal({ customer: rec, newEmail: '', sendResetLink: true, loading: false, error: '', success: '' })}
                                    style={{ width: '100%', padding: '0.48rem 0.7rem', borderRadius: '9px', border: '1px solid rgba(255,146,28,0.4)', background: '#fff7ed', color: '#c2410c', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
                                  >
                                    <IconLock size={13} /> Alterar E-mail do Cliente
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        }

                        if (rec._recordType === 'compra') {
                          return (
                            <div key={`comp-${rec.id || idx}`} className="glass-panel" style={{ padding: '1.25rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderLeft: '4px solid #7c3aed' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                                <div>
                                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#0f172a' }}>{rec.supplier || 'Fornecedor não informado'}</div>
                                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                    {rec._dateRef ? new Date(rec._dateRef).toLocaleDateString('pt-BR') : 'Compra'}
                                    {rec.document ? ` · NF ${rec.document}` : ''}
                                  </div>
                                </div>
                                <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#f5f3ff', color: '#6d28d9', padding: '3px 8px', borderRadius: '999px' }}>
                                  Compra
                                </span>
                              </div>
                              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '0.85rem', borderRadius: '10px', flex: 1, fontSize: '0.83rem', display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span style={{ color: '#64748b' }}>Etapa (Kanban):</span>
                                  <span style={{ fontWeight: 700, color: rec.status === 'Recebido' ? '#15803d' : '#6d28d9' }}>{rec.status || 'Requisição'}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span style={{ color: '#64748b' }}>Itens:</span>
                                  <span style={{ fontWeight: 700 }}>{Array.isArray(rec.products) ? `${rec.products.length} item(ns)` : '—'}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span style={{ color: '#64748b' }}>Valor Total:</span>
                                  <span style={{ fontWeight: 800, color: '#0f172a' }}>R$ {Number(rec.totalValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '0.48rem', fontSize: '0.78rem' }}
                                onClick={() => setActiveTab('compras')}
                              >
                                Abrir no Kanban de Compras
                              </button>
                            </div>
                          );
                        }

                        if (rec._recordType === 'servico') {
                          return (
                            <div key={`srv-${rec.id || idx}`} className="glass-panel" style={{ padding: '1.25rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderLeft: '4px solid #16a34a' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                                <div>
                                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#0f172a' }}>{rec.customerName || 'Cliente'}</div>
                                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                    {rec.osNumber || 'OS'}{rec.queueTicket ? ` · Senha ${rec.queueTicket}` : ''}
                                    {rec.scheduledDate ? ` · ${rec.scheduledDate.split('-').reverse().join('/')}` : ''}
                                  </div>
                                </div>
                                <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#dcfce7', color: '#166534', padding: '3px 8px', borderRadius: '999px' }}>
                                  {rec.status || 'Agendada'}
                                </span>
                              </div>
                              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '0.85rem', borderRadius: '10px', flex: 1, fontSize: '0.83rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                <div><strong>Serviço:</strong> {rec.serviceName}</div>
                                {rec.unitName && <div><strong>Unidade:</strong> {rec.unitName}</div>}
                                {rec.productName && <div><strong>Material:</strong> {rec.productName}</div>}
                                {rec.serviceReport && (
                                  <div style={{ fontSize: '0.77rem', color: '#166534', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '7px', padding: '0.38rem 0.55rem' }}>
                                    <strong>Feito:</strong> {rec.serviceReport}
                                  </div>
                                )}
                                {Number(rec.rating || 0) > 0 && (
                                  <div style={{ fontSize: '0.77rem', color: '#92400e' }}>
                                    <strong>Avaliação:</strong> {'★'.repeat(Number(rec.rating))} ({rec.rating}/5)
                                  </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.15rem' }}>
                                  <span style={{ color: '#64748b' }}>Valor:</span>
                                  <strong>R$ {Number(rec.totalValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '0.45rem' }}>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ flex: 1, padding: '0.48rem', fontSize: '0.78rem' }}
                                  onClick={() => exportServiceOrderPdf(rec, currentUser?.company || 'GESTE', currentUser?.companyCnpj || '')}
                                >
                                  PDF OS
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  style={{ flex: 1, padding: '0.48rem', fontSize: '0.78rem' }}
                                  onClick={() => setActiveTab('servicos')}
                                >
                                  Ver em Serviços
                                </button>
                              </div>
                            </div>
                          );
                        }

                        // Card de Pedido / Venda
                        const deal = rec;
                        return (
                          <div key={`ped-${deal.id || idx}`} className="glass-panel" style={{ padding: '1.25rem', borderRadius: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderLeft: `4px solid ${deal.source === 'vitrine' ? 'var(--primary-color)' : 'var(--warning)'}` }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                              <div>
                                <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#0f172a' }}>{deal.client || 'Cliente não informado'}</div>
                                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{deal.date ? new Date(deal.date).toLocaleDateString('pt-BR') : ''}</div>
                              </div>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#fff7ed', color: '#c2410c', padding: '3px 8px', borderRadius: '999px' }}>
                                Pedido #{String(deal.id || '').slice(-6)}
                              </span>
                            </div>
                            
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '0.85rem', borderRadius: '10px', flex: 1, fontSize: '0.83rem', display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: '#64748b' }}>Status:</span>
                                <span style={{ fontWeight: 700, color: 'var(--primary-color)' }}>{deal.status}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: '#64748b' }}>Entrega:</span>
                                <span style={{ fontWeight: 700 }}>{deal.shippingStatus || 'Aguardando'}</span>
                              </div>
                              {deal.value || deal.total ? (
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span style={{ color: '#64748b' }}>Valor Total:</span>
                                  <span style={{ fontWeight: 700 }}>R$ {Number(deal.value || deal.total || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</span>
                                </div>
                              ) : null}
                            </div>

                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <button className="btn-secondary" style={{ flex: 1, padding: '0.48rem', fontSize: '0.78rem' }} onClick={() => {
                                const num = deal.phone || deal.customerPhone;
                                if (num) {
                                  const cleanNum = String(num).replace(/\D/g, '');
                                  window.open(`https://wa.me/55${cleanNum}`, '_blank');
                                } else alert('Telefone não informado');
                              }}>WhatsApp</button>
                              <button className="btn-primary" style={{ flex: 1, padding: '0.48rem', fontSize: '0.78rem' }} onClick={() => { setSystemDetailsModal(deal); updateDoc(doc(db, 'deals', deal.id), { chatViewedByAdmin: true }).catch(console.error); }}>
                                Detalhes
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              );
            })()}
          </div>
          </div>
        )}

      </main>

      {/* Footer (exibido apenas no site; oculto dentro do aplicativo Android) */}
      {!isRunningInAndroidApp() && (
        <footer className="app-footer">
          © 2026 Direitos Reservados GESTE
        </footer>
      )}
      </div>
      </div>

      {systemDetailsModal && (() => {
        // Enrich deal/customer data with real-time Firebase customers data and spreadsheet data
        const d = systemDetailsModal;
        const isCustomerOnlyRecord = d._recordType === 'cliente';
        const sheetPedidos = (sheetsData && sheetsData['Pedidos vitrine']) || [];
        const sheetVendas = (sheetsData && sheetsData['Vendas e controle']) || [];
        const sheetClientes = (sheetsData && (sheetsData['Clientes'] || sheetsData['Clientes vitrine'])) || [];
        
        const matchingCustomer = isCustomerOnlyRecord
          ? d
          : customers.find(c =>
              (d.customerUid && (c.uid === d.customerUid || c.id === d.customerUid)) ||
              (d.customerEmail && c.email && c.email.toLowerCase() === d.customerEmail.toLowerCase()) ||
              (c.cpf && (c.cpf === d.cpf || c.cpf === d.customerCpf)) ||
              (c.name && c.name.toLowerCase() === (d.client || '').toLowerCase())
            );
        const matchingSheet = sheetPedidos.find(row => 
          (row['CPF'] && d.cpf && row['CPF'] === d.cpf) ||
          (row['CPF'] && d.customerCpf && row['CPF'] === d.customerCpf) ||
          (row['USUARIO'] && d.client && row['USUARIO'].toLowerCase() === d.client.toLowerCase())
        ) || sheetClientes.find(row => 
          (row['CPF'] && d.cpf && row['CPF'] === d.cpf) ||
          (row['CPF'] && d.customerCpf && row['CPF'] === d.customerCpf) ||
          (row['EMAIL'] && (d.email || d.customerEmail) && row['EMAIL'].toLowerCase() === (d.email || d.customerEmail).toLowerCase()) ||
          (row['NOME'] && d.client && row['NOME'].toLowerCase() === d.client.toLowerCase())
        ) || sheetVendas.find(row => 
          (row['NOME DOS CLIENTES'] && d.client && row['NOME DOS CLIENTES'].toLowerCase() === d.client.toLowerCase())
        );

        const customerDealsHistory = isCustomerOnlyRecord
          ? deals.filter(dl =>
              (d.uid && dl.customerUid === d.uid) ||
              (d.email && (dl.customerEmail || '').toLowerCase() === d.email.toLowerCase()) ||
              (d.name && (dl.client || '').toLowerCase() === d.name.toLowerCase())
            )
          : [];
        
        const enriched = {
          ...d,
          email: d.email || d.customerEmail || (matchingCustomer && matchingCustomer.email) || (matchingSheet && matchingSheet['EMAIL']) || 'Não informado',
          passwordHint: d.passwordHint || (matchingCustomer && matchingCustomer.passwordHint) || (matchingSheet && (matchingSheet['DICA DE SENHA'] || matchingSheet['DICA SENHA'])) || '',
          address: d.address || (matchingCustomer && [matchingCustomer.address, matchingCustomer.neighborhood, matchingCustomer.city, matchingCustomer.state].filter(Boolean).join(', ')) || (matchingSheet && matchingSheet['ENDEREÇO']) || 'Não informado',
          phone: d.phone || d.customerPhone || (matchingCustomer && matchingCustomer.phone) || (matchingSheet && (matchingSheet['N° DE TEEFONE'] || matchingSheet['N° TELEFONE'] || matchingSheet['TELEFONE'])) || 'Não informado',
          birthday: d.birthday || (matchingCustomer && (matchingCustomer.birthday || matchingCustomer.birthDate)) || (matchingSheet && (matchingSheet['DATA DE NASCIMENTO'] || matchingSheet['Nascimento/Aniversário'])) || '',
          salesperson: d.salesperson || (matchingSheet && matchingSheet['VENDEDOR ESCOLHIDO']) || 'Nenhum / Auto-atendimento',
          paymentMethod: d.paymentMethod || d.checkoutMethod || (matchingSheet && matchingSheet['METODO DE PAGAMENTO']) || 'Não informado',
          maxDeliveryDays: d.maxDeliveryDays || (matchingSheet && matchingSheet['PRAZO DE ENTREGA']) || '',
          shippingStatus: d.shippingStatus || (matchingSheet && matchingSheet['STATUS DE ENTREGA']) || 'Aguardando',
        };
        const customerForEmailEdit = matchingCustomer || {
          uid: d.customerUid || d.uid || '',
          id: d.customerUid || d.uid || d.id || '',
          name: enriched.client || d.name || 'Cliente',
          email: enriched.email !== 'Não informado' ? enriched.email : '',
        };
        return (
        <div className="modal-overlay" style={{ zIndex: 1200 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '900px', width: '95%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
              <h2>{isCustomerOnlyRecord ? `Ficha do Cliente — ${enriched.client || d.name}` : `Detalhes do Pedido #${(d.id || 'N/A').slice(-6).toUpperCase()}`}</h2>
              <button className="close-btn" onClick={() => { setSystemDetailsModal(null); setRevealedPiiState({ uid: '', loading: false, data: null, error: '' }); }}>×</button>
            </div>
            
            <div className="system-details-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1.25rem', borderRadius: '1rem', border: '1px solid var(--glass-border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                  <h3 style={{ margin: 0, color: 'var(--primary-color)' }}>Dados do Cliente</h3>
                  {(matchingCustomer?.piiSealed || d.piiSealed) && (
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0', padding: '0.18rem 0.55rem', borderRadius: '999px' }}>
                      Cofre AES-256 em Camadas
                    </span>
                  )}
                </div>
                {(() => {
                  const targetPiiUid = customerForEmailEdit.uid || customerForEmailEdit.id || '';
                  const isRevealedHere = revealedPiiState.uid === targetPiiUid && !!revealedPiiState.data;
                  const rev = isRevealedHere ? revealedPiiState.data : null;
                  const fullRevAddr = rev ? [rev.address, rev.neighborhood, rev.city, rev.state, rev.zip].filter(Boolean).join(', ') : '';
                  return (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.9rem' }}>
                        <div><strong>Nome:</strong> {enriched.client || (matchingCustomer && matchingCustomer.name) || 'Não informado'}</div>
                        <div><strong>CPF/CNPJ:</strong> {rev?.cpf || maskCpfDisplay(enriched.cpfMasked || enriched.cpf || enriched.customerCpf)}</div>
                        <div><strong>E-mail de Cadastro:</strong> {rev?.email || enriched.email}</div>
                        <div><strong>Telefone / WhatsApp:</strong> {rev?.phone || enriched.phone}</div>
                        <div><strong>Nascimento:</strong> {enriched.birthday ? new Date(enriched.birthday + 'T12:00:00').toLocaleDateString('pt-BR') : 'Não informado'}</div>
                        <div><strong>Endereço:</strong> {fullRevAddr || enriched.address}</div>
                        {enriched.lastLoginAt && (
                          <div><strong>Último Acesso na Loja:</strong> {new Date(enriched.lastLoginAt).toLocaleString('pt-BR')}</div>
                        )}
                      </div>

                      {isManager && targetPiiUid && (
                        <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px dashed #cbd5e1' }}>
                          {!isRevealedHere ? (
                            <button
                              type="button"
                              disabled={revealedPiiState.loading}
                              onClick={() => handleRevealCustomerPii(targetPiiUid)}
                              style={{ width: '100%', padding: '0.55rem 0.85rem', borderRadius: '10px', border: '1px solid #93c5fd', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
                            >
                              <IconLock size={14} /> {revealedPiiState.loading ? 'Validando cofre...' : 'Revelar Dados do Cofre (Auditado)'}
                            </button>
                          ) : (
                            <div style={{ fontSize: '0.75rem', color: '#166534', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '0.45rem 0.65rem', fontWeight: 700 }}>
                              Dados descriptografados em memória para esta sessão (acesso registrado na auditoria LGPD).
                            </div>
                          )}
                          {revealedPiiState.uid === targetPiiUid && revealedPiiState.error && (
                            <div style={{ marginTop: '0.35rem', fontSize: '0.74rem', color: '#b91c1c' }}>{revealedPiiState.error}</div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}

                {isAdmin && (
                  <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed #cbd5e1' }}>
                    <button
                      type="button"
                      onClick={() => setEmailChangeModal({ customer: customerForEmailEdit, newEmail: '', sendResetLink: true, loading: false, error: '', success: '' })}
                      style={{ width: '100%', padding: '0.6rem 0.9rem', borderRadius: '10px', border: '1px solid rgba(255,146,28,0.45)', background: '#fff7ed', color: '#9a3412', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
                    >
                      <IconLock size={14} /> Alterar E-mail de Acesso (Admin)
                    </button>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.35rem', lineHeight: 1.35 }}>
                      Segurança da informação: confirme a identidade do cliente no WhatsApp antes de trocar o e-mail.
                    </div>
                  </div>
                )}
              </div>
              
              {!isCustomerOnlyRecord ? (
                <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1.25rem', borderRadius: '1rem', border: '1px solid var(--glass-border)' }}>
                  <h3 style={{ marginTop: 0, color: 'var(--primary-color)' }}>Detalhes do Pedido</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.9rem' }}>
                    <div><strong>Data e Hora:</strong> {enriched.date ? new Date(enriched.date).toLocaleString('pt-BR') : 'Não informado'}</div>
                    <div><strong>Origem:</strong> {enriched.source === 'vitrine' ? 'Online (Vitrine Virtual)' : 'Venda Física (Balcão/CRM)'}</div>
                    <div><strong>Vendedor:</strong> {enriched.salesperson}</div>
                    <div><strong>Prazo de Entrega:</strong> {enriched.maxDeliveryDays ? enriched.maxDeliveryDays + ' dias úteis' : 'Não aplicável'}</div>
                    <div><strong>Status do Pedido:</strong> <span style={{ fontWeight: 'bold', color: 'var(--primary-color)' }}>{enriched.status}</span></div>
                    <div><strong>Status de Entrega:</strong> {enriched.shippingStatus}</div>
                  </div>
                </div>
              ) : (
                <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1.25rem', borderRadius: '1rem', border: '1px solid var(--glass-border)' }}>
                  <h3 style={{ marginTop: 0, color: 'var(--primary-color)' }}>Histórico de Compras ({customerDealsHistory.length})</h3>
                  {customerDealsHistory.length === 0 ? (
                    <p style={{ fontSize: '0.86rem', color: '#64748b', margin: 0 }}>
                      Este cliente já acessou e cadastrou-se na loja online, mas ainda não concluiu nenhum pedido.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                      {customerDealsHistory.map(cd => (
                        <div key={cd.id} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.65rem 0.8rem', fontSize: '0.82rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                            <span>Pedido #{String(cd.id).slice(-6)}</span>
                            <span style={{ color: '#059669' }}>R$ {Number(cd.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div style={{ color: '#64748b', fontSize: '0.75rem', marginTop: '2px' }}>
                            {cd.date ? new Date(cd.date).toLocaleDateString('pt-BR') : ''} · {cd.paymentMethod || 'Online'} · {cd.shippingStatus || cd.status}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {!isCustomerOnlyRecord && (
            <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1.25rem', borderRadius: '1rem', border: '1px solid var(--glass-border)', marginBottom: '1.5rem' }}>
              <h3 style={{ marginTop: 0, color: 'var(--primary-color)' }}>Pagamento e Produtos</h3>
              <div style={{ marginBottom: '1rem' }}>
                <strong>Método de Pagamento:</strong> {enriched.paymentMethod}
              </div>
              
              {enriched.products && Array.isArray(enriched.products) && enriched.products.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                    <thead>
                      <tr style={{ background: 'rgba(0,0,0,0.05)', textAlign: 'left' }}>
                        <th style={{ padding: '0.75rem' }}>SKU</th>
                        <th style={{ padding: '0.75rem' }}>Produto</th>
                        <th style={{ padding: '0.75rem', textAlign: 'center' }}>Qtd</th>
                        <th style={{ padding: '0.75rem', textAlign: 'right' }}>V. Unitário</th>
                        <th style={{ padding: '0.75rem', textAlign: 'right' }}>Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {enriched.products.map((p, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                          <td style={{ padding: '0.75rem' }}>{p.sku || p.id || '-'}</td>
                          <td style={{ padding: '0.75rem' }}>{p.name || p.title}</td>
                          <td style={{ padding: '0.75rem', textAlign: 'center' }}>{p.quantity || p.cartQuantity || 1}</td>
                          <td style={{ padding: '0.75rem', textAlign: 'right' }}>R$ {Number(p.price || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                          <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 'bold' }}>R$ {(Number(p.price || 0) * (p.quantity || p.cartQuantity || 1)).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan="4" style={{ padding: '1rem 0.75rem', textAlign: 'right', fontWeight: 'bold', fontSize: '1.1rem' }}>Total Geral:</td>
                        <td style={{ padding: '1rem 0.75rem', textAlign: 'right', fontWeight: 'bold', fontSize: '1.2rem', color: 'var(--success)' }}>
                          R$ {Number(enriched.value || enriched.total || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : enriched.products && typeof enriched.products === 'string' ? (
                <div style={{ padding: '1rem', background: 'rgba(0,0,0,0.03)', borderRadius: '0.5rem' }}>
                  <strong>Itens:</strong> {enriched.products}
                </div>
              ) : (
                <p style={{ color: 'var(--text-secondary)' }}>Nenhum produto listado neste pedido.</p>
              )}
            </div>
            )}

            <div className="form-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1.5rem' }}>
              {!isCustomerOnlyRecord && <button className="btn-secondary" onClick={() => window.print()} style={{ padding: '0.75rem 1.75rem' }}>Imprimir Recibo</button>}
              <button className="btn-primary" onClick={() => setSystemDetailsModal(null)} style={{ padding: '0.75rem 2.5rem' }}>Fechar</button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Modal Seguro de Alteração de E-mail do Cliente — EXCLUSIVO ADMINISTRADOR */}
      {emailChangeModal && isAdmin && (
        <div className="modal-overlay" style={{ zIndex: 1450 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '480px', width: '94%', padding: '1.5rem', borderRadius: '16px', background: '#ffffff' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '0.85rem', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.08rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <IconLock size={18} style={{ color: '#FF921C' }} /> Alterar E-mail do Cliente
              </h2>
              <button className="close-btn" onClick={() => setEmailChangeModal(null)}>×</button>
            </div>

            <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '0.75rem 0.9rem', fontSize: '0.78rem', color: '#9a3412', marginBottom: '1rem', lineHeight: 1.45 }}>
              <strong>Segurança da Informação:</strong> esta ação é restrita a Administradores. Confirme antes com o cliente via WhatsApp o nome, CPF ou dica de senha para evitar acesso indevido.
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem 0.9rem', fontSize: '0.82rem', marginBottom: '1rem' }}>
              <div><strong>Cliente:</strong> {emailChangeModal.customer.name || 'Cliente'}</div>
              <div style={{ marginTop: '3px' }}><strong>E-mail atual:</strong> {emailChangeModal.customer.email || 'Não informado'}</div>
              {emailChangeModal.customer.passwordHint && (
                <div style={{ marginTop: '3px' }}><strong>Dica de senha:</strong> <span style={{ fontFamily: 'monospace', color: '#c2410c', fontWeight: 700 }}>{emailChangeModal.customer.passwordHint}</span></div>
              )}
            </div>

            {emailChangeModal.error && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: '10px', padding: '0.7rem 0.85rem', fontSize: '0.8rem', marginBottom: '0.9rem' }}>
                {emailChangeModal.error}
              </div>
            )}

            {emailChangeModal.success ? (
              <div>
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', borderRadius: '10px', padding: '0.85rem 0.95rem', fontSize: '0.83rem', marginBottom: '1rem', lineHeight: 1.45 }}>
                  {emailChangeModal.success}
                </div>
                <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={() => setEmailChangeModal(null)}>
                  Concluir
                </button>
              </div>
            ) : (
              <form onSubmit={handleAdminChangeCustomerEmail}>
                <div className="form-group">
                  <label>Novo E-mail informado pelo cliente</label>
                  <input
                    type="email"
                    required
                    autoFocus
                    placeholder="novo.email@exemplo.com"
                    value={emailChangeModal.newEmail}
                    onChange={e => setEmailChangeModal(prev => ({ ...prev, newEmail: e.target.value, error: '' }))}
                  />
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: '#334155', marginBottom: '1.1rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={!!emailChangeModal.sendResetLink}
                    onChange={e => setEmailChangeModal(prev => ({ ...prev, sendResetLink: e.target.checked }))}
                  />
                  <span>Enviar e-mail personalizado para o cliente criar uma nova senha no novo endereço</span>
                </label>

                <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn-secondary" onClick={() => setEmailChangeModal(null)} disabled={emailChangeModal.loading}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn-primary" disabled={emailChangeModal.loading}>
                    {emailChangeModal.loading ? 'Atualizando...' : 'Confirmar Troca de E-mail'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Tela Dedicada de Cadastro de Novo Produto (Ampla em 2 Colunas — sem cardzinho apertado!) */}
      {isModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1200, background: '#f1f5f9', overflowY: 'auto', padding: '1rem 1rem 3rem' }}>
          <form onSubmit={handleAddItem} style={{ maxWidth: '1120px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Barra superior fixa */}
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '0.95rem 1.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', position: 'sticky', top: '0.5rem', zIndex: 10, boxShadow: '0 6px 20px rgba(15,23,42,0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)} style={{ padding: '0.48rem 0.9rem', fontSize: '0.84rem' }}>
                  ← Voltar
                </button>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>Cadastrar Novo Produto</h2>
                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Preencha os dados da peça, localização/lote, forma de recebimento e ficha técnica</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.6rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary">Salvar Produto</button>
              </div>
            </div>

            {/* Grade Ampla 2 Colunas */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.15rem', alignItems: 'start' }}>
              {/* Coluna Esquerda: Dados Principais + Fotos + Localização e Lote */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.55rem' }}>1. Dados da Peça e Estoque</h3>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Nome do Produto</label>
                  <input type="text" required placeholder="Ex: Kit Relação CG 160 / Pneu MTB Aro 29" value={newItem.name} onChange={e => setNewItem({...newItem, name: e.target.value})} />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      SKU
                      <button type="button" onClick={() => setSkuGenOpen(!skuGenOpen)} style={{ background: 'none', border: 'none', color: 'var(--primary-color)', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700 }}>
                        {skuGenOpen ? 'Fechar' : '✨ Gerar'}
                      </button>
                    </label>
                    <input type="text" required value={newItem.sku} onChange={e => setNewItem({...newItem, sku: e.target.value.toUpperCase()})} placeholder="Ex: MOT-007" />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Categoria</label>
                    <select value={newItem.category} onChange={e => setNewItem({...newItem, category: e.target.value})} style={{ width: '100%', padding: '0.72rem', borderRadius: '8px', border: '1px solid var(--glass-border)' }}>
                      <option value="Peças de Bicicleta">Peças de Bicicleta</option>
                      <option value="Peças de Moto">Peças de Moto</option>
                      <option value="Acessórios Moto/Bike">Acessórios Moto/Bike</option>
                      <option value="Pneus e Câmaras">Pneus e Câmaras</option>
                      <option value="Óleos e Lubrificantes">Óleos e Lubrificantes</option>
                      <option value="Ferramentas">Ferramentas</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>
                </div>

                {skuGenOpen && (
                  <div style={{ padding: '0.9rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                    <input type="text" placeholder="Nome (Ex: Pneu)" value={skuGen.name} onChange={e => setSkuGen({...skuGen, name: e.target.value})} style={{ padding: '0.48rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                    <input type="text" placeholder="Detalhe 1 (Ex: Aro29)" value={skuGen.char1} onChange={e => setSkuGen({...skuGen, char1: e.target.value})} style={{ padding: '0.48rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                    <input type="text" placeholder="Detalhe 2 (Ex: MTB)" value={skuGen.char2} onChange={e => setSkuGen({...skuGen, char2: e.target.value})} style={{ padding: '0.48rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                    <button type="button" onClick={generateSku} className="btn-primary" style={{ padding: '0.48rem', fontSize: '0.8rem' }}>Aplicar SKU</button>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Preço de Venda (R$)</label>
                    <input type="number" step="0.01" required min="0" value={newItem.price} onChange={e => setNewItem({...newItem, price: e.target.value})} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Quantidade em Estoque</label>
                    <input type="number" required min="0" value={newItem.quantity} onChange={e => setNewItem({...newItem, quantity: e.target.value})} />
                  </div>
                </div>

                {/* Localização e Lote (Rastreabilidade limpa — sem CT-e/Transportadora) */}
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem', display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '0.7rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Localização (Setor / Corredor / Prateleira)</label>
                    <input type="text" required placeholder="Ex: Corredor B2 - Prateleira 3" value={newItem.location} onChange={e => setNewItem({...newItem, location: e.target.value})} style={{ background: '#fff' }} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Lote (Rastreabilidade)</label>
                    <input type="text" placeholder="Ex: LOTE-2026-01" value={newItem.batchCode} onChange={e => setNewItem({...newItem, batchCode: e.target.value})} style={{ background: '#fff' }} />
                  </div>
                </div>

                {/* Fotos */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Fotos do Produto (1 ou mais)</label>
                  <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', background: '#f8fafc', padding: '0.75rem', borderRadius: '10px', border: '1px dashed #cbd5e1' }}>
                    {(newItem.imageUrls || []).map((url, idx) => (
                      <div key={idx} style={{ position: 'relative' }}>
                        <img src={url} alt={`Preview ${idx}`} style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                        <button type="button" onClick={() => setNewItem(prev => { const next = (prev.imageUrls || []).filter((_, i) => i !== idx); return { ...prev, imageUrls: next, imageUrl: next[0] || '' }; })} style={{ position: 'absolute', top: '-5px', right: '-5px', width: '18px', height: '18px', borderRadius: '50%', border: 'none', background: '#ef4444', color: '#fff', fontSize: '10px', cursor: 'pointer', fontWeight: 800 }}>×</button>
                      </div>
                    ))}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        const files = Array.from(e.target.files);
                        const urls = [];
                        files.forEach(file => {
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            urls.push(reader.result);
                            if (urls.length === files.length) {
                              setNewItem(prev => { const newUrls = [...(prev.imageUrls || []), ...urls]; return { ...prev, imageUrls: newUrls, imageUrl: newUrls[0] }; });
                            }
                          };
                          reader.readAsDataURL(file);
                        });
                      }}
                      style={{ flex: 1 }}
                    />
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Recebimento (Entrega / Retirada na Loja) + Parcelamento + Ficha Técnica */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.55rem' }}>2. Entrega, Retirada e Ficha Técnica</h3>

                {/* Recebimento do produto */}
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>Como o cliente pode receber este produto?</div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#15803d' }}>
                    <input type="checkbox" checked={newItem.allowPickup !== false} onChange={e => setNewItem(prev => ({ ...prev, allowPickup: e.target.checked, allowDelivery: !e.target.checked ? true : prev.allowDelivery }))} style={{ width: '17px', height: '17px' }} />
                    <span>Disponível para Retirada na Loja (Grátis no balcão)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                    <input type="checkbox" checked={newItem.allowDelivery !== false} onChange={e => setNewItem(prev => ({ ...prev, allowDelivery: e.target.checked, allowPickup: !e.target.checked ? true : prev.allowPickup }))} style={{ width: '17px', height: '17px' }} />
                    <span>Disponível para Entrega (frete calculado por CEP / distância)</span>
                  </label>
                  {newItem.allowDelivery !== false && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.82rem', color: '#475569', paddingLeft: '1.5rem' }}>
                      <input type="checkbox" checked={newItem.freeShipping} onChange={e => setNewItem({...newItem, freeShipping: e.target.checked})} style={{ width: '16px', height: '16px' }} />
                      <span>Oferecer Frete Grátis neste produto</span>
                    </label>
                  )}
                </div>

                {/* Parcelamento */}
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.85rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.84rem' }}>
                    <input type="checkbox" checked={newItem.allowInstallments} onChange={e => setNewItem({...newItem, allowInstallments: e.target.checked})} style={{ width: '16px', height: '16px' }} />
                    <span>Permitir Parcelamento no Cartão</span>
                  </label>
                  {newItem.allowInstallments && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginTop: '0.65rem' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.78rem' }}>Máx. Parcelas</label>
                        <input type="number" min="1" max="12" value={newItem.maxInstallments} onChange={e => setNewItem({...newItem, maxInstallments: Number(e.target.value)})} style={{ background: '#fff' }} />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={newItem.hasInterest} onChange={e => setNewItem({...newItem, hasInterest: e.target.checked})} style={{ width: '15px', height: '15px' }} />
                          <span>Com juros?</span>
                        </label>
                        {newItem.hasInterest && (
                          <input type="number" step="0.01" min="0" placeholder="% juros" value={newItem.interestRate} onChange={e => setNewItem({...newItem, interestRate: Number(e.target.value)})} style={{ marginTop: '0.3rem', background: '#fff' }} />
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {renderProductSpecsAndServiceFields(newItem, setNewItem, 'new')}
              </div>
            </div>
          </form>
        </div>
      )}
      {/* Modal: Registrar Avaria / Produto com Defeito */}
      {damageModal && (
        <div className="modal-overlay" onClick={() => setDamageModal(null)}>
          <div className="modal-content glass-panel" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#b91c1c' }}>Registrar Avaria / Produto com Defeito</h2>
              <button className="close-btn" onClick={() => setDamageModal(null)}>×</button>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.35rem', lineHeight: 1.45 }}>
              A quantidade informada é retirada do <strong>estoque vendável</strong> (não aparece para venda na loja), separada em quarentena e lançada em <strong>Perdas/Avarias</strong> sem distorcer o Giro de Vendas.
            </p>
            <form onSubmit={handleSubmitDamageReport} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginTop: '0.75rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Produto Afetado</label>
                <select
                  required
                  value={damageModal.itemId}
                  onChange={e => setDamageModal(prev => ({ ...prev, itemId: e.target.value }))}
                  style={{ width: '100%', padding: '0.62rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                >
                  {items.map(it => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.sku}) — {it.quantity} un. boas
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Quantidade Avariada</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={damageModal.quantity}
                    onChange={e => setDamageModal(prev => ({ ...prev, quantity: e.target.value }))}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Tipo de Avaria / Defeito</label>
                  <select
                    value={damageModal.defectType}
                    onChange={e => setDamageModal(prev => ({ ...prev, defectType: e.target.value }))}
                    style={{ width: '100%', padding: '0.62rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  >
                    <option value="Defeito de Fabricação">Defeito de Fabricação</option>
                    <option value="Avaria no Transporte">Avaria no Transporte</option>
                    <option value="Embalagem Danificada">Embalagem Danificada</option>
                    <option value="Peça Oxidada / Vencida">Peça Oxidada / Vencida</option>
                    <option value="Devolução com Defeito">Devolução com Defeito</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Destino da Peça</label>
                <select
                  value={damageModal.disposition}
                  onChange={e => setDamageModal(prev => ({ ...prev, disposition: e.target.value }))}
                  style={{ width: '100%', padding: '0.62rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                >
                  <option value="Quarentena / Em Análise">Quarentena / Em Análise (separar do estoque bom)</option>
                  <option value="Devolver ao Fornecedor / Garantia">Devolver ao Fornecedor / Acionar Garantia</option>
                  <option value="Descarte Definitivo">Descarte Definitivo (baixa total)</option>
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Observação (opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: Risco na carcaça / pacote rasgado na entrega do fornecedor"
                  value={damageModal.note}
                  onChange={e => setDamageModal(prev => ({ ...prev, note: e.target.value }))}
                />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={() => setDamageModal(null)}>Cancelar</button>
                <button type="submit" className="btn-primary" style={{ background: '#dc2626' }} disabled={damageModal.saving}>
                  {damageModal.saving ? 'Registrando...' : 'Confirmar Baixa por Avaria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Chart Modal */}
      {isChartModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '800px', width: '90%' }}>
            <div className="modal-header">
              <h2>Movimentação de Estoque (Jan - Dez)</h2>
              <button className="close-btn" onClick={() => setIsChartModalOpen(false)}>×</button>
            </div>
            <div style={{ width: '100%', height: 400, marginTop: '1rem' }}>
              <ResponsiveContainer>
                <LineChart
                  data={chartData}
                  margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
                  <XAxis dataKey="name" stroke="var(--text-secondary)" />
                  <YAxis stroke="var(--text-secondary)" />
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--glass-bg)', borderColor: 'var(--glass-border)', color: 'var(--text-primary)', borderRadius: '8px' }}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="entradas" name="Entradas" stroke="var(--success)" activeDot={{ r: 8 }} strokeWidth={3} />
                  <Line type="monotone" dataKey="saidas" name="Saídas" stroke="var(--danger)" strokeWidth={3} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Coupon Modal */}
      {isCouponModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2>Novo Cupom</h2>
              <button className="close-btn" onClick={() => setIsCouponModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAddCoupon}>
              <div className="form-group">
                <label>Código do Cupom</label>
                <input 
                  type="text" 
                  required 
                  placeholder="Ex: OFERTA10"
                  value={newCoupon.code}
                  onChange={e => setNewCoupon({...newCoupon, code: e.target.value.toUpperCase()})}
                />
              </div>
              <div className="form-group">
                <label>Desconto (%)</label>
                <input 
                  type="number" 
                  required 
                  min="1"
                  max="100"
                  value={newCoupon.discount}
                  onChange={e => setNewCoupon({...newCoupon, discount: e.target.value})}
                />
              </div>
              <div className="form-group">
                <label>Data de Validade (Opcional)</label>
                <input 
                  type="date" 
                  value={newCoupon.expireDate}
                  onChange={e => setNewCoupon({...newCoupon, expireDate: e.target.value})}
                />
              </div>
              <div className="form-group">
                <label>Valor Mínimo de Compra (R$)</label>
                <input 
                  type="number" 
                  min="0"
                  step="0.01"
                  value={newCoupon.minPurchaseValue}
                  onChange={e => setNewCoupon({...newCoupon, minPurchaseValue: e.target.value})}
                />
              </div>
              <div className="form-group">
                <label>Limite de Usos (Opcional)</label>
                <input 
                  type="number" 
                  min="1"
                  placeholder="Sem limite"
                  value={newCoupon.usageLimit}
                  onChange={e => setNewCoupon({...newCoupon, usageLimit: e.target.value})}
                />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={() => setIsCouponModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary">Criar Cupom</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tela Dedicada de Edição / Ajuste Geral do Produto (Ampla em 2 Colunas — só Localização + Lote) */}
      {isEditModalOpen && editItem && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1200, background: '#f1f5f9', overflowY: 'auto', padding: '1rem 1rem 3rem' }}>
          <form onSubmit={handleEditSubmit} style={{ maxWidth: '1120px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '0.95rem 1.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', position: 'sticky', top: '0.5rem', zIndex: 10, boxShadow: '0 6px 20px rgba(15,23,42,0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button type="button" className="btn-secondary" onClick={() => { setIsEditModalOpen(false); setEditItem(null); }} style={{ padding: '0.48rem 0.9rem', fontSize: '0.84rem' }}>
                  ← Voltar
                </button>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>Editar Produto</h2>
                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{editItem.name} · SKU {editItem.sku}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '9px', padding: '0.55rem 0.95rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem' }}
                  onClick={async () => {
                    if (window.confirm('Deseja realmente apagar este produto?')) {
                      await handleDelete(editItem.id, true);
                      setIsEditModalOpen(false);
                      setEditItem(null);
                    }
                  }}
                >
                  Apagar Produto
                </button>
                <button type="submit" className="btn-primary">Salvar Alterações</button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.15rem', alignItems: 'start' }}>
              {/* Coluna Esquerda */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.55rem' }}>1. Dados Principais, Localização e Lote</h3>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Nome do Produto</label>
                  <input type="text" required value={editFormData.name} onChange={e => setEditFormData({...editFormData, name: e.target.value})} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>SKU (Código)</label>
                    <input type="text" required value={editFormData.sku} onChange={e => setEditFormData({...editFormData, sku: e.target.value})} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Categoria</label>
                    <input type="text" required value={editFormData.category} onChange={e => setEditFormData({...editFormData, category: e.target.value})} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Preço (R$)</label>
                    <input type="number" step="0.01" required min="0" value={editFormData.price} onChange={e => setEditFormData({...editFormData, price: e.target.value})} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Quantidade em Estoque</label>
                    <input type="number" required min="0" value={editFormData.quantity} onChange={e => setEditFormData({...editFormData, quantity: e.target.value})} />
                  </div>
                </div>

                {/* Localização e Lote (Rastreabilidade limpa) */}
                <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>Localização e Lote (Troca de Localidade)</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Ao mudar a localização ou o lote, o sistema registra automaticamente uma transferência no Histórico.</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '0.7rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Localização Atual / Nova Localização</label>
                      <input type="text" placeholder="Ex: Prateleira B2 · Loja Centro" value={editFormData.location} onChange={e => setEditFormData({...editFormData, location: e.target.value})} style={{ background: '#fff' }} />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Lote</label>
                      <input type="text" placeholder="Ex: LOTE-2026-A" value={editFormData.batchCode} onChange={e => setEditFormData({...editFormData, batchCode: e.target.value})} style={{ background: '#fff' }} />
                    </div>
                  </div>
                  {String(editFormData.location || '').trim().toLowerCase() !== String(editItem.location || '').trim().toLowerCase() && (
                    <div style={{ background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '9px', padding: '0.65rem 0.85rem', fontSize: '0.79rem', color: '#3730a3' }}>
                      <strong>Troca de localidade detectada:</strong> <em>{editItem.location || 'Não informada'}</em> → <strong>{editFormData.location || 'Não informada'}</strong>.
                    </div>
                  )}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Motivo / Observação da Troca (opcional)</label>
                    <input type="text" placeholder="Ex: Mudança de prateleira / reposição no balcão" value={editFormData.transferReason} onChange={e => setEditFormData({...editFormData, transferReason: e.target.value})} style={{ background: '#fff' }} />
                  </div>
                  {Array.isArray(editItem.locationHistory) && editItem.locationHistory.length > 0 && (
                    <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '0.65rem' }}>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#475569', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                        Histórico de Localidades ({editItem.locationHistory.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxHeight: '120px', overflowY: 'auto' }}>
                        {editItem.locationHistory.slice(0, 8).map((h, i) => (
                          <div key={i} style={{ fontSize: '0.75rem', color: '#334155', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '7px', padding: '0.38rem 0.65rem' }}>
                            <strong>{h.fromLocation} → {h.toLocation}</strong>
                            {h.batchCode ? ` · Lote: ${h.batchCode}` : ''}
                            {h.reason ? ` · ${h.reason}` : ''}
                            <span style={{ color: '#64748b' }}> ({h.date ? new Date(h.date).toLocaleDateString('pt-BR') : ''})</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Fotos */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Fotos do Produto</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', flexWrap: 'wrap', background: '#f8fafc', padding: '0.75rem', borderRadius: '10px', border: '1px dashed #cbd5e1' }}>
                    {(editFormData.imageUrls || []).map((url, i) => (
                      <div key={i} style={{ position: 'relative' }}>
                        <img src={url} alt={`Preview ${i}`} style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                        <button type="button" onClick={() => setEditFormData(prev => ({...prev, imageUrls: prev.imageUrls.filter((_, idx) => idx !== i), imageUrl: prev.imageUrls.length > 1 && i === 0 ? prev.imageUrls[1] : (prev.imageUrls.length === 1 ? '' : prev.imageUrl)}))} style={{ position: 'absolute', top: '-5px', right: '-5px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: '19px', height: '19px', cursor: 'pointer', fontSize: '10px', fontWeight: 800 }}>×</button>
                      </div>
                    ))}
                    {editFormData.imageUrl && (!editFormData.imageUrls || editFormData.imageUrls.length === 0) && (
                      <div style={{ position: 'relative' }}>
                        <img src={editFormData.imageUrl} alt="Preview" style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                        <button type="button" onClick={() => setEditFormData(prev => ({...prev, imageUrl: ''}))} style={{ position: 'absolute', top: '-5px', right: '-5px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: '19px', height: '19px', cursor: 'pointer', fontSize: '10px', fontWeight: 800 }}>×</button>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        const files = Array.from(e.target.files);
                        const urls = [];
                        files.forEach(file => {
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            urls.push(reader.result);
                            if (urls.length === files.length) {
                              setEditFormData(prev => {
                                const newUrls = [...(prev.imageUrls || []), ...urls];
                                return { ...prev, imageUrls: newUrls, imageUrl: newUrls[0] };
                              });
                            }
                          };
                          reader.readAsDataURL(file);
                        });
                      }}
                      style={{ flex: 1 }}
                    />
                  </div>
                </div>
              </div>

              {/* Coluna Direita */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.55rem' }}>2. Entrega, Retirada e Ficha Técnica</h3>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>Opções de Recebimento deste Produto</div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#15803d' }}>
                    <input type="checkbox" checked={editFormData.allowPickup !== false} onChange={e => setEditFormData(prev => ({ ...prev, allowPickup: e.target.checked, allowDelivery: !e.target.checked ? true : prev.allowDelivery }))} style={{ width: '17px', height: '17px' }} />
                    <span>Disponível para Retirada na Loja (Grátis)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                    <input type="checkbox" checked={editFormData.allowDelivery !== false} onChange={e => setEditFormData(prev => ({ ...prev, allowDelivery: e.target.checked, allowPickup: !e.target.checked ? true : prev.allowPickup }))} style={{ width: '17px', height: '17px' }} />
                    <span>Disponível para Entrega (frete calculado por CEP / distância)</span>
                  </label>
                  {editFormData.allowDelivery !== false && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.82rem', color: '#475569', paddingLeft: '1.5rem' }}>
                      <input type="checkbox" checked={editFormData.freeShipping} onChange={e => setEditFormData({...editFormData, freeShipping: e.target.checked})} style={{ width: '16px', height: '16px' }} />
                      <span>Oferecer Frete Grátis neste produto</span>
                    </label>
                  )}
                </div>

                {renderProductSpecsAndServiceFields(editFormData, setEditFormData, 'edit')}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Revisão Manual e Segura de Cancelamento (NUNCA estorna sem confirmação explícita da loja!) */}
      {cancelReviewModal && (() => {
        const linkedDeal = deals.find(d => d.id === cancelReviewModal.dealId);
        const hasMpPayment = Boolean(linkedDeal?.mpPaymentId || cancelReviewModal.ticket?.dealMpPaymentId);
        return (
          <div className="modal-overlay" style={{ zIndex: 1300 }} onClick={() => !cancelReviewModal.submitting && setCancelReviewModal(null)}>
            <div className="modal-content glass-panel" style={{ maxWidth: '540px', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <h2 style={{ margin: 0, fontSize: '1.12rem', color: '#0f172a' }}>Analisar Solicitação de Cancelamento</h2>
                <button className="close-btn" disabled={cancelReviewModal.submitting} onClick={() => setCancelReviewModal(null)}>×</button>
              </div>

              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '0.8rem 0.95rem', marginBottom: '0.9rem', fontSize: '0.82rem', color: '#92400e', lineHeight: 1.45 }}>
                <strong>Proteção Financeira:</strong> nenhum reembolso é feito automaticamente. Converse com o cliente no <strong>Chat do Pedido</strong>, verifique a situação da peça e escolha abaixo se deseja aprovar ou recusar.
              </div>

              {linkedDeal && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.85rem 1rem', marginBottom: '0.9rem', fontSize: '0.84rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <strong>Pedido #{String(linkedDeal.id).slice(-6)} · {linkedDeal.client}</strong>
                    <strong style={{ color: '#ea580c' }}>R$ {Number(linkedDeal.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.25rem' }}>
                    Pagamento: {linkedDeal.paymentMethod || '—'} · Status: {linkedDeal.shippingStatus || linkedDeal.status}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ marginTop: '0.6rem', padding: '0.38rem 0.75rem', fontSize: '0.78rem', fontWeight: 700 }}
                    onClick={() => {
                      const targetId = linkedDeal.id;
                      setCancelReviewModal(null);
                      setInternalChat({ dealId: targetId, msg: '' });
                    }}
                  >
                    Abrir Chat do Pedido para conversar antes
                  </button>
                </div>
              )}

              <div className="form-group" style={{ marginBottom: '0.9rem' }}>
                <label style={{ fontWeight: 700, fontSize: '0.84rem' }}>Resposta / Parecer oficial da loja para o cliente *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Ex: Confirmamos a devolução da peça intacta no balcão, cancelamento aprovado e reembolso combinado."
                  value={cancelReviewModal.responseText}
                  onChange={e => setCancelReviewModal(prev => ({ ...prev, responseText: e.target.value }))}
                  style={{ width: '100%', padding: '0.65rem 0.8rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' }}
                />
              </div>

              {hasMpPayment && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '0.85rem 0.95rem', marginBottom: '1rem' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, color: '#991b1b' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cancelReviewModal.doMpRefund)}
                      onChange={e => setCancelReviewModal(prev => ({ ...prev, doMpRefund: e.target.checked, confirmWord: '' }))}
                      style={{ width: '17px', height: '17px', marginTop: '2px' }}
                    />
                    <span>Acionar estorno online no Mercado Pago agora (desmarcado por padrão — só marque se quiser devolver o dinheiro imediatamente pela API)</span>
                  </label>
                  {cancelReviewModal.doMpRefund && (
                    <div style={{ marginTop: '0.6rem' }}>
                      <label style={{ display: 'block', fontSize: '0.76rem', color: '#7f1d1d', marginBottom: '0.25rem', fontWeight: 700 }}>
                        Digite <strong>ESTORNAR</strong> para confirmar a devolução financeira:
                      </label>
                      <input
                        type="text"
                        placeholder="ESTORNAR"
                        value={cancelReviewModal.confirmWord}
                        onChange={e => setCancelReviewModal(prev => ({ ...prev, confirmWord: e.target.value }))}
                        style={{ width: '100%', padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid #f87171', fontSize: '0.84rem', background: '#fff' }}
                      />
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={cancelReviewModal.submitting}
                  onClick={() => handleSubmitCancelDecision('reject')}
                  style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1d4ed8', borderColor: '#bfdbfe', background: '#eff6ff' }}
                >
                  Recusar (Manter Pedido Ativo)
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={cancelReviewModal.submitting}
                  onClick={() => handleSubmitCancelDecision('approve')}
                  style={{ background: '#dc2626', fontSize: '0.82rem', fontWeight: 700 }}
                >
                  {cancelReviewModal.submitting
                    ? 'Processando...'
                    : (cancelReviewModal.doMpRefund ? 'Aprovar Cancelamento + Estornar MP' : 'Aprovar Cancelamento e Devolver Estoque')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Nova Ordem de Serviço Presencial (salva cliente na hora) */}
      {isNewServiceOrderModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h2>Nova Ordem de Serviço (Presencial)</h2>
              <button className="close-btn" onClick={() => setIsNewServiceOrderModalOpen(false)}>×</button>
            </div>
            <p style={{ margin: '0 0 1rem 0', fontSize: '0.82rem', color: '#64748b' }}>
              Preencha os dados do cliente e o serviço ofertado. O cliente é salvo automaticamente na base da loja no momento em que a OS é aberta.
            </p>
            <form onSubmit={handleCreateManualServiceOrder} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Parte 1: Dados do Cliente */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.95rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.7rem' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>1. Dados do Cliente</div>
                  {customers.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={e => {
                        const found = customers.find(c => (c.uid || c.id) === e.target.value);
                        if (found) {
                          setNewServiceOrder(prev => ({
                            ...prev,
                            customerName: found.name || prev.customerName,
                            customerPhone: found.phone || prev.customerPhone,
                            customerEmail: found.email || prev.customerEmail,
                            customerCpf: found.cpfMasked || found.cpf || prev.customerCpf,
                            customerAddress: found.address || prev.customerAddress,
                          }));
                        }
                      }}
                      style={{ padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.76rem', maxWidth: '230px' }}
                    >
                      <option value="">Puxar cliente já cadastrado...</option>
                      {customers.map(c => (
                        <option key={c.uid || c.id} value={c.uid || c.id}>{c.name || c.email} {c.phone ? `(${c.phone})` : ''}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.7rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Nome do Cliente *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Maria Oliveira"
                      value={newServiceOrder.customerName}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, customerName: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Telefone / WhatsApp *</label>
                    <input
                      type="text"
                      required
                      placeholder="(00) 90000-0000"
                      value={newServiceOrder.customerPhone}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, customerPhone: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>E-mail do Cliente (para entrar no portal)</label>
                    <input
                      type="email"
                      placeholder="cliente@email.com"
                      value={newServiceOrder.customerEmail}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, customerEmail: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Senha escolhida pelo cliente (opcional — cria acesso ao portal)</label>
                    <input
                      type="password"
                      placeholder="Mínimo 6 caracteres"
                      value={newServiceOrder.customerPassword || ''}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, customerPassword: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>CPF / Documento (opcional)</label>
                    <input
                      type="text"
                      placeholder="000.000.000-00"
                      value={newServiceOrder.customerCpf}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, customerCpf: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Unidade de Atendimento</label>
                    {Array.isArray(tenantCompanyRecord?.serviceUnits) && tenantCompanyRecord.serviceUnits.length > 0 ? (
                      <select
                        value={newServiceOrder.unitName || ''}
                        onChange={e => setNewServiceOrder(prev => ({ ...prev, unitName: e.target.value }))}
                        style={{ background: '#ffffff', width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                      >
                        <option value="">Selecione a unidade...</option>
                        {tenantCompanyRecord.serviceUnits.map((u, idx) => (
                          <option key={u.id || idx} value={u.name}>{u.name}{u.address ? ` — ${u.address}` : ''}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="Ex: Matriz Centro (cadastre suas unidades em Serviços → Unidades)"
                        value={newServiceOrder.unitName || ''}
                        onChange={e => setNewServiceOrder(prev => ({ ...prev, unitName: e.target.value }))}
                        style={{ background: '#ffffff' }}
                      />
                    )}
                  </div>
                  <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Endereço / Local Complementar (opcional)</label>
                    <input
                      type="text"
                      placeholder="Rua, número, bairro (se for atendimento externo)"
                      value={newServiceOrder.customerAddress}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, customerAddress: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                </div>
              </div>

              {/* Parte 2: Produto Vendido & Serviço Ofertado */}
              <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '12px', padding: '0.95rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', marginBottom: '0.7rem' }}>2. Produto Vendido e Serviço Ofertado</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.7rem' }}>
                  <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Vincular produto do catálogo (opcional)</label>
                    <select
                      value={newServiceOrder.selectedProductId}
                      onChange={e => {
                        const prodId = e.target.value;
                        const prod = items.find(i => i.id === prodId);
                        if (prod) {
                          const totalCalc = Number(prod.price || 0) + (prod.includesService ? Number(prod.servicePrice || 0) : 0);
                          setNewServiceOrder(prev => ({
                            ...prev,
                            selectedProductId: prodId,
                            productName: prod.name || '',
                            serviceName: prod.serviceName || prev.serviceName || 'Instalação / Serviço Técnico',
                            serviceDetails: prod.serviceDescription || prev.serviceDetails,
                            totalValue: totalCalc > 0 ? String(totalCalc) : prev.totalValue,
                            deductStock: true,
                          }));
                        } else {
                          setNewServiceOrder(prev => ({ ...prev, selectedProductId: '', deductStock: false }));
                        }
                      }}
                      style={{ background: '#ffffff', width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    >
                      <option value="">Sem produto do estoque (ou digite livremente abaixo)</option>
                      {items.map(it => (
                        <option key={it.id} value={it.id}>
                          {it.name} — R$ {Number(it.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}{it.includesService ? ` (${it.serviceName || 'Com Serviço'})` : ''} (Est: {it.quantity})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>O que está sendo vendido / Item</label>
                    <input
                      type="text"
                      placeholder="Ex: Ar-condicionado 12000 BTU"
                      value={newServiceOrder.productName}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, productName: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Tipo de Serviço Ofertado *</label>
                    {Array.isArray(tenantCompanyRecord?.serviceTypes) && tenantCompanyRecord.serviceTypes.length > 0 && (
                      <select
                        value=""
                        onChange={e => {
                          const picked = tenantCompanyRecord.serviceTypes.find(st => st.name === e.target.value);
                          if (picked) {
                            setNewServiceOrder(prev => ({
                              ...prev,
                              serviceName: picked.name,
                              totalValue: picked.price > 0 ? String(picked.price) : prev.totalValue,
                            }));
                          }
                        }}
                        style={{ background: '#ffffff', width: '100%', padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', marginBottom: '0.4rem', fontSize: '0.78rem' }}
                      >
                        <option value="">Escolher tipo cadastrado...</option>
                        {tenantCompanyRecord.serviceTypes.map((st, idx) => (
                          <option key={st.id || idx} value={st.name}>
                            {st.name}{Number(st.price || 0) > 0 ? ` — R$ ${Number(st.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      required
                      placeholder="Ex: Instalação completa / Manutenção"
                      value={newServiceOrder.serviceName}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, serviceName: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Data do Agendamento</label>
                    <input
                      type="date"
                      value={newServiceOrder.scheduledDate}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, scheduledDate: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Horário</label>
                    <input
                      type="time"
                      value={newServiceOrder.scheduledTime}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, scheduledTime: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Valor Total (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0,00"
                      value={newServiceOrder.totalValue}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, totalValue: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Pagamento</label>
                    <select
                      value={newServiceOrder.paymentStatus}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, paymentStatus: e.target.value }))}
                      style={{ background: '#ffffff', width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    >
                      <option value="A Receber na Hora">Pagar na Hora do Serviço</option>
                      <option value="Pago">Já Pago no Balcão</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Técnico / Responsável</label>
                    <input
                      type="text"
                      placeholder="Nome do responsável"
                      value={newServiceOrder.technician}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, technician: e.target.value }))}
                      style={{ background: '#ffffff' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Status Inicial</label>
                    <select
                      value={newServiceOrder.status}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, status: e.target.value }))}
                      style={{ background: '#ffffff', width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                    >
                      <option value="Agendada">Agendada</option>
                      <option value="Em Execução">Em Execução</option>
                      <option value="Concluída">Concluída</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Observação do Cliente (opcional)</label>
                    <textarea
                      rows={2}
                      placeholder="Observações informadas pelo cliente sobre o atendimento..."
                      value={newServiceOrder.serviceDetails}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, serviceDetails: e.target.value }))}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.84rem', fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>O que foi feito no material (Relatório do Serviço — fica visível para o cliente e no Sistema)</label>
                    <textarea
                      rows={2}
                      placeholder="Ex: Trocada peça X, feito teste de funcionamento, calibragem e entrega ao cliente..."
                      value={newServiceOrder.serviceReport || ''}
                      onChange={e => setNewServiceOrder(prev => ({ ...prev, serviceReport: e.target.value }))}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #86efac', background: '#f0fdf4', fontSize: '0.84rem', fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
                    />
                  </div>
                  {newServiceOrder.selectedProductId && (
                    <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', fontWeight: 700, color: '#9a3412', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={!!newServiceOrder.deductStock}
                        onChange={e => setNewServiceOrder(prev => ({ ...prev, deductStock: e.target.checked }))}
                        style={{ width: '16px', height: '16px' }}
                      />
                      Dar baixa automática de 1 unidade deste produto no estoque
                    </label>
                  )}
                </div>
              </div>

              <div className="form-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setIsNewServiceOrderModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary" disabled={isSavingServiceOrder}>
                  {isSavingServiceOrder ? 'Abrindo OS...' : 'Abrir Ordem de Serviço'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar O Que Foi Feito no Material (Relatório Técnico da OS) */}
      {serviceReportModal && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h2>O que foi feito — {serviceReportModal.os.osNumber || 'OS'}</h2>
              <button className="close-btn" onClick={() => setServiceReportModal(null)}>×</button>
            </div>
            <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.82rem', color: '#64748b' }}>
              Descreva tudo o que foi executado no material/produto de <strong>{serviceReportModal.os.customerName}</strong> ({serviceReportModal.os.serviceName}). Esse registro fica salvo na Biblioteca do Sistema e aparece para o cliente no portal da loja.
            </p>
            <form onSubmit={handleSaveServiceReport} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <textarea
                rows={4}
                required
                placeholder="Ex: Feita inspeção completa, substituído componente X, limpeza interna e teste final aprovado..."
                value={serviceReportModal.reportText}
                onChange={e => setServiceReportModal(prev => ({ ...prev, reportText: e.target.value }))}
                style={{ width: '100%', padding: '0.7rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
              />
              <div className="form-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setServiceReportModal(null)}>Cancelar</button>
                <button type="submit" className="btn-primary" disabled={serviceReportModal.saving}>
                  {serviceReportModal.saving ? 'Salvando...' : 'Salvar Relatório'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Offer Modal */}
      {isOfferModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Adicionar Oferta Relâmpago</h2>
              <button className="close-btn" onClick={() => setIsOfferModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAddOfferSubmit}>
              <div className="form-group">
                <label>Selecione o Produto</label>
                <select required value={offerFormData.itemId} onChange={e => setOfferFormData({...offerFormData, itemId: e.target.value})}>
                  <option value="">-- Escolha um produto --</option>
                  {items.map(i => (
                    <option key={i.id} value={i.id}>{i.sku} - {i.name} (R$ {Number(i.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})})</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Novo Valor Promocional (R$)</label>
                <input type="number" step="0.01" min="0.01" required value={offerFormData.offerPrice} onChange={e => setOfferFormData({...offerFormData, offerPrice: e.target.value})} />
              </div>
              <div className="form-group">
                <label>Duração da Oferta (Horas)</label>
                <input type="number" min="1" required value={offerFormData.hours} onChange={e => setOfferFormData({...offerFormData, hours: e.target.value})} placeholder="Ex: 24" />
                <small style={{ color: 'var(--text-secondary)' }}>O cronômetro na vitrine iniciará a partir de agora com a duração definida.</small>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={() => setIsOfferModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary" style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }}>Lançar Oferta</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Order Modal */}
      {isOrderModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel">
            <div className="modal-header">
              <h2>Novo Pedido de Compra</h2>
              <button className="close-btn" onClick={() => setIsOrderModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAddOrder}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label>Fornecedor</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="Nome da Indústria/Fornecedor"
                    value={newOrder.supplier}
                    onChange={e => setNewOrder({...newOrder, supplier: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>CNPJ do Fornecedor</label>
                  <input 
                    type="text" 
                    placeholder="00.000.000/0001-00"
                    value={newOrder.cnpj}
                    onChange={e => setNewOrder({...newOrder, cnpj: e.target.value})}
                  />
                </div>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
                <div className="form-group">
                  <label>Número da NF-e (Opcional na requisição)</label>
                  <input 
                    type="text" 
                    placeholder="000000000"
                    value={newOrder.document}
                    onChange={e => setNewOrder({...newOrder, document: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Data de Emissão</label>
                  <input 
                    type="date" 
                    value={newOrder.issueDate}
                    onChange={e => setNewOrder({...newOrder, issueDate: e.target.value})}
                  />
                </div>
              </div>
              
              <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1rem', borderRadius: '0.5rem', border: '1px solid var(--glass-border)' }}>
                <h4 style={{ margin: '0 0 1rem 0' }}>Adicionar Produtos ao Pedido</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <input type="text" placeholder="Código (SKU)" value={orderProduct.sku} onChange={e => setOrderProduct({...orderProduct, sku: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} />
                  <input type="text" placeholder="Nome do Produto" value={orderProduct.name} onChange={e => setOrderProduct({...orderProduct, name: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <input type="number" placeholder="Qtd" value={orderProduct.quantity} onChange={e => setOrderProduct({...orderProduct, quantity: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} min="1" />
                  <input type="number" step="0.01" placeholder="Custo Unit." value={orderProduct.price} onChange={e => setOrderProduct({...orderProduct, price: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} min="0" />
                  <input type="text" placeholder="Localização" value={orderProduct.location} onChange={e => setOrderProduct({...orderProduct, location: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} />
                </div>
                <button type="button" onClick={handleAddProductToOrder} style={{ width: '100%', background: 'var(--success)', color: 'white', padding: '0.5rem', borderRadius: '0.25rem', border: 'none', cursor: 'pointer' }}>+ Incluir Produto na Lista</button>
              </div>

              {newOrder.products.length > 0 && (
                <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--glass-border)', borderRadius: '0.5rem', padding: '0.5rem' }}>
                  <table style={{ width: '100%', fontSize: '0.8rem' }}>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Produto</th>
                        <th>Qtd</th>
                        <th>Preço</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {newOrder.products.map((p, i) => (
                        <tr key={i}>
                          <td>{p.sku}</td>
                          <td>{p.name}</td>
                          <td>{p.quantity}</td>
                          <td>R$ {p.price}</td>
                          <td><button type="button" onClick={() => handleRemoveProductFromOrder(i)} style={{ color: 'red', background: 'none', border: 'none', cursor: 'pointer' }}>X</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--glass-bg)', padding: '1rem', borderRadius: '0.5rem', border: '1px solid var(--glass-border)' }}>
                <span style={{ fontWeight: 'bold' }}>Valor Total Calculado:</span>
                <span style={{ fontSize: '1.2rem', color: 'var(--success)', fontWeight: 'bold' }}>R$ {newOrder.totalValue.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={() => setIsOrderModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary">Criar Requisição</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast flutuante instantâneo quando um cliente envia mensagem */}
      {adminLiveMsgToast && !internalChat && (
        <div
          style={{
            position: 'fixed',
            top: '16px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'calc(100% - 24px)',
            maxWidth: '480px',
            background: '#0f172a',
            color: '#ffffff',
            borderRadius: '14px',
            padding: '0.85rem 1rem',
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.35)',
            zIndex: 1490,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem'
          }}
        >
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: adminLiveMsgToast.type === 'sale' ? 'rgba(16,185,129,0.22)' : 'rgba(255,146,28,0.2)', color: adminLiveMsgToast.type === 'sale' ? '#34d399' : '#FF921C', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {adminLiveMsgToast.type === 'sale' ? <IconShoppingBag size={19} /> : <IconMessageCircle size={19} />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: adminLiveMsgToast.type === 'sale' ? '#34d399' : '#FF921C', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {adminLiveMsgToast.title || 'Novo aviso'}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {adminLiveMsgToast.text}
            </div>
          </div>
          <button
            type="button"
            onClick={() => adminLiveMsgToast.type === 'sale' ? handleViewSaleFromNotif(adminLiveMsgToast.dealId) : handleOpenClientChatFromNotif(adminLiveMsgToast.dealId)}
            style={{ background: adminLiveMsgToast.type === 'sale' ? '#10b981' : '#FF921C', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.45rem 0.8rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
          >
            {adminLiveMsgToast.type === 'sale' ? 'Ver Pedido' : 'Responder'}
          </button>
        </div>
      )}

      {/* Central de Notificações em Tela Cheia (App e Site) — 100% responsiva e com swipe para dispensar */}
      {showNotifications && (() => {
        const totalVisibleAdminNotifs = visibleOnlineSales.length + visibleClientChats.length + visibleStockAlerts.length + (isAdmin ? pendingApprovals.length : 0);
        return (
          <div
            style={{ position: 'fixed', inset: 0, width: '100%', maxWidth: '100vw', height: '100dvh', background: '#f8fafc', zIndex: 1380, display: 'flex', flexDirection: 'column', padding: 0, margin: 0, overflow: 'hidden', boxSizing: 'border-box' }}
          >
            {/* Cabeçalho fixo compacto que cabe perfeitamente em qualquer celular */}
            <div style={{ background: '#ffffff', borderBottom: '1px solid #e2e8f0', padding: '0.75rem 0.85rem', flexShrink: 0, width: '100%', boxSizing: 'border-box' }}>
              <div style={{ maxWidth: '860px', width: '100%', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    aria-label="Voltar"
                    style={{ width: '36px', height: '36px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc', color: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer', flexShrink: 0 }}
                  >
                    <IconArrowLeft size={18} />
                  </button>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Notificações</h2>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                  {(visibleOnlineSales.length + visibleClientChats.length + visibleStockAlerts.length) > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllAdminNotifs}
                      style={{ border: '1px solid #e2e8f0', borderRadius: '999px', padding: '0.35rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', background: '#f8fafc', color: '#475569', flexShrink: 0 }}
                    >
                      Limpar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleAdminPush}
                    style={{
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0.36rem 0.72rem',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: adminPushEnabled ? '#dcfce7' : '#FF921C',
                      color: adminPushEnabled ? '#166534' : '#ffffff',
                      flexShrink: 0
                    }}
                  >
                    {adminPushEnabled ? 'Ativas' : 'Ativar'}
                  </button>
                </div>
              </div>

              {/* Abas compactas de filtro */}
              <div style={{ maxWidth: '860px', width: '100%', margin: '0.7rem auto 0', display: 'flex', gap: '0.4rem', overflowX: 'auto', paddingBottom: '2px', WebkitOverflowScrolling: 'touch' }}>
                {[
                  { id: 'todas', label: 'Todas', count: totalAdminBellCount },
                  { id: 'vendas', label: 'Vendas', count: newOnlineSaleDeals.length },
                  { id: 'mensagens', label: 'Mensagens', count: unreadClientMsgDeals.length },
                  { id: 'estoque', label: 'Estoque', count: visibleStockAlerts.length },
                  ...(isAdmin ? [{ id: 'equipe', label: 'Equipe', count: pendingApprovals.length }] : []),
                ].map((t) => {
                  const active = adminNotifTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAdminNotifTab(t.id)}
                      style={{
                        flexShrink: 0,
                        padding: '0.38rem 0.78rem',
                        borderRadius: '999px',
                        border: active ? 'none' : '1px solid #e2e8f0',
                        background: active ? '#FF921C' : '#ffffff',
                        color: active ? '#ffffff' : '#475569',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                    >
                      <span>{t.label}</span>
                      {t.count > 0 && (
                        <span style={{ background: active ? 'rgba(255,255,255,0.28)' : '#ef4444', color: '#ffffff', fontSize: '0.66rem', padding: '1px 5px', borderRadius: '999px' }}>
                          {t.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Conteúdo rolável */}
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch', padding: '0.85rem 0.85rem 2rem', width: '100%', boxSizing: 'border-box' }}>
              <div style={{ maxWidth: '860px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', boxSizing: 'border-box' }}>
                {/* Card compacto de status de alertas no celular (funciona fora do app no APK v1.2.0+) */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '0.8rem 0.9rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', boxSizing: 'border-box' }}>
                  <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>
                      {adminPushEnabled ? 'Alertas no celular ativos' : 'Receba alertas fora do app'}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '2px', lineHeight: 1.35 }}>
                      {adminPushEnabled
                        ? 'Novas vendas online e mensagens de clientes chegam direto na barra do seu celular.'
                        : 'Ative para ser avisado na barra do celular quando vender um produto ou receber mensagem.'}
                    </div>
                  </div>
                  {adminPushEnabled ? (
                    <button
                      type="button"
                      onClick={() => {
                        const testId = `admin-test-${Date.now()}`;
                        if (window.GesteAndroid?.showNotification) {
                          window.GesteAndroid.showNotification(testId, 'GESTE Gestão · Teste OK!', 'Você receberá alertas de novas vendas e mensagens de clientes aqui na barra do celular!', 'test');
                        } else if ('Notification' in window && Notification.permission === 'granted') {
                          new Notification('GESTE Gestão · Teste OK!', { body: 'Alertas de vendas e mensagens funcionando!', icon: logo });
                        } else {
                          alert('Para receber alertas na barra do Android fora do app, instale o APK GESTE Gestão atualizado.');
                        }
                      }}
                      style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '9px', padding: '0.38rem 0.7rem', fontSize: '0.73rem', fontWeight: 700, color: '#334155', cursor: 'pointer', flexShrink: 0 }}
                    >
                      Testar no celular
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleToggleAdminPush}
                      style={{ background: '#FF921C', border: 'none', borderRadius: '9px', padding: '0.4rem 0.78rem', fontSize: '0.74rem', fontWeight: 700, color: '#ffffff', cursor: 'pointer', flexShrink: 0 }}
                    >
                      Ativar agora
                    </button>
                  )}
                </div>

                {totalVisibleAdminNotifs > 0 && (
                  <div style={{ fontSize: '0.71rem', color: '#94a3b8', textAlign: 'center' }}>
                    Deslize um card para o lado ou toque em × para limpar
                  </div>
                )}

                {/* SEÇÃO 1: NOVAS VENDAS / COMPRAS ONLINE */}
                {(adminNotifTab === 'todas' || adminNotifTab === 'vendas') && (
                  <>
                    {visibleOnlineSales.length > 0 && (
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#64748b', marginTop: '0.15rem' }}>
                        Vendas Online ({newOnlineSaleDeals.length} {newOnlineSaleDeals.length === 1 ? 'nova' : 'novas'})
                      </div>
                    )}
                    {visibleOnlineSales.map((deal) => {
                      const isNew = !deal.viewedByAdmin;
                      const dismissKey = `sale-${deal.id}`;
                      const formattedDate = deal.date
                        ? new Date(deal.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                        : '';
                      const productsSummary = Array.isArray(deal.products) && deal.products.length > 0
                        ? deal.products.map(p => `${p.quantity || 1}x ${p.name}`).join(', ')
                        : (deal.title || 'Pedido na vitrine online');
                      const handleDismissSale = () => {
                        dismissAdminNotif(dismissKey);
                        if (!deal.viewedByAdmin) {
                          updateDoc(doc(db, 'deals', deal.id), { viewedByAdmin: true }).catch(() => {});
                        }
                      };
                      return (
                        <SwipeDismissCard key={dismissKey} onDismiss={handleDismissSale}>
                          <div
                            style={{
                              background: isNew ? '#ecfdf5' : '#ffffff',
                              border: isNew ? '1.5px solid #34d399' : '1px solid #e2e8f0',
                              borderRadius: '14px',
                              padding: '0.85rem 0.9rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.45rem',
                              boxSizing: 'border-box'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', background: isNew ? '#059669' : '#f0fdf4', color: isNew ? '#ffffff' : '#15803d', padding: '0.18rem 0.55rem', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700 }}>
                                <IconShoppingBag size={12} /> {isNew ? 'Nova Venda' : 'Venda Online'}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                                <span style={{ fontSize: '0.7rem', color: '#64748b' }}>{formattedDate}</span>
                                <button
                                  type="button"
                                  onClick={handleDismissSale}
                                  aria-label="Remover notificação"
                                  style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                                >
                                  <IconClose size={14} />
                                </button>
                              </div>
                            </div>
                            <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', wordBreak: 'break-word' }}>
                              {deal.client || 'Cliente'} · R$ {Number(deal.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: '0.78rem', color: '#334155', background: isNew ? '#ffffff' : '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.5rem 0.65rem', lineHeight: 1.4, wordBreak: 'break-word' }}>
                              <strong>Pedido #{deal.id.slice(-6)}</strong> ({deal.paymentMethod || 'Online'}): {productsSummary}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => handleOpenClientChatFromNotif(deal.id)}
                                style={{ background: '#ffffff', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '9px', padding: '0.4rem 0.75rem', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Chat
                              </button>
                              <button
                                type="button"
                                onClick={() => handleViewSaleFromNotif(deal.id)}
                                style={{ background: '#059669', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.4rem 0.85rem', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Ver Pedido
                              </button>
                            </div>
                          </div>
                        </SwipeDismissCard>
                      );
                    })}
                    {adminNotifTab === 'vendas' && visibleOnlineSales.length === 0 && (
                      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.8rem 1rem', textAlign: 'center', color: '#64748b' }}>
                        <IconShoppingBag size={26} style={{ color: '#cbd5e1', marginBottom: '0.4rem' }} />
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#334155' }}>Nenhuma venda online pendente</div>
                        <div style={{ fontSize: '0.76rem', marginTop: '0.2rem' }}>Assim que um cliente finalizar uma compra na loja, aparecerá aqui e no seu celular.</div>
                      </div>
                    )}
                  </>
                )}

                {/* SEÇÃO 2: MENSAGENS DE CLIENTES */}
                {(adminNotifTab === 'todas' || adminNotifTab === 'mensagens') && (
                  <>
                    {visibleClientChats.length > 0 && (
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#64748b', marginTop: '0.15rem' }}>
                        Mensagens de Clientes ({unreadClientMsgDeals.length} não {unreadClientMsgDeals.length === 1 ? 'lida' : 'lidas'})
                      </div>
                    )}
                    {visibleClientChats.map((deal) => {
                      const lastMsg = [...(deal.messages || [])].reverse().find(m => m.role !== 'system');
                      const isUnread = unreadClientMsgDeals.some(u => u.id === deal.id);
                      const dismissKey = `msg-${deal.id}-${lastMsg?.date || '0'}`;
                      const formattedDate = lastMsg?.date
                        ? new Date(lastMsg.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                        : '';
                      const handleDismissMsg = () => {
                        dismissAdminNotif(dismissKey);
                        if (!deal.chatViewedByAdmin) {
                          updateDoc(doc(db, 'deals', deal.id), { chatViewedByAdmin: true }).catch(() => {});
                        }
                      };
                      return (
                        <SwipeDismissCard key={dismissKey} onDismiss={handleDismissMsg}>
                          <div
                            style={{
                              background: isUnread ? '#fffaf5' : '#ffffff',
                              border: isUnread ? '1.5px solid rgba(255, 146, 28, 0.55)' : '1px solid #e2e8f0',
                              borderRadius: '14px',
                              padding: '0.85rem 0.9rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.45rem',
                              boxSizing: 'border-box'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', background: isUnread ? '#FF921C' : '#eff6ff', color: isUnread ? '#ffffff' : '#1d4ed8', padding: '0.18rem 0.55rem', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700 }}>
                                <IconMessageCircle size={12} /> {isUnread ? 'Nova Mensagem' : 'Atendimento'}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                                <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{formattedDate}</span>
                                <button
                                  type="button"
                                  onClick={handleDismissMsg}
                                  aria-label="Remover notificação"
                                  style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                                >
                                  <IconClose size={14} />
                                </button>
                              </div>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a', wordBreak: 'break-word' }}>
                              {deal.client || 'Cliente'} · Pedido #{deal.id.slice(-6)}
                            </div>
                            {lastMsg?.text && (
                              <div style={{ fontSize: '0.81rem', color: '#334155', background: '#f8fafc', border: '1px solid #f1f5f9', borderRadius: '10px', padding: '0.55rem 0.7rem', lineHeight: 1.4, wordBreak: 'break-word' }}>
                                <strong>{lastMsg.role === 'client' ? 'Cliente' : 'Você'}:</strong> "{lastMsg.text}"
                              </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="btn-primary"
                                style={{ padding: '0.42rem 0.85rem', fontSize: '0.78rem', borderRadius: '9px' }}
                                onClick={() => handleOpenClientChatFromNotif(deal.id)}
                              >
                                {isUnread ? 'Responder no Chat' : 'Abrir Conversa'}
                              </button>
                            </div>
                          </div>
                        </SwipeDismissCard>
                      );
                    })}
                    {adminNotifTab === 'mensagens' && visibleClientChats.length === 0 && (
                      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.8rem 1rem', textAlign: 'center', color: '#64748b' }}>
                        <IconMessageCircle size={26} style={{ color: '#cbd5e1', marginBottom: '0.4rem' }} />
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#334155' }}>Nenhuma mensagem pendente</div>
                        <div style={{ fontSize: '0.76rem', marginTop: '0.2rem' }}>Quando um cliente enviar uma mensagem na loja, ela aparecerá aqui e no seu celular.</div>
                      </div>
                    )}
                  </>
                )}

                {/* SEÇÃO 3: APROVAÇÕES DE EQUIPE (ADMIN) */}
                {isAdmin && (adminNotifTab === 'todas' || adminNotifTab === 'equipe') && pendingApprovals.length > 0 && (
                  <>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#64748b', marginTop: '0.15rem' }}>
                      Aprovações de Equipe ({pendingApprovals.length})
                    </div>
                    <div style={{ background: '#fff7ed', border: '1px solid rgba(255, 146, 28, 0.4)', borderRadius: '14px', padding: '0.85rem 0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem', flexWrap: 'wrap', boxSizing: 'border-box' }}>
                      <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#9a3412' }}>
                          {pendingApprovals.length} {pendingApprovals.length === 1 ? 'cadastro aguardando' : 'cadastros aguardando'} aprovação
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#c2410c' }}>
                          Revise e aprove os novos colaboradores em Sistema.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '0.42rem 0.85rem', fontSize: '0.78rem', borderRadius: '9px' }}
                        onClick={() => { setShowNotifications(false); setActiveTab('sistema'); }}
                      >
                        Revisar Equipe
                      </button>
                    </div>
                  </>
                )}

                {isAdmin && adminNotifTab === 'equipe' && pendingApprovals.length === 0 && (
                  <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.8rem 1rem', textAlign: 'center', color: '#64748b', fontSize: '0.84rem' }}>
                    Nenhuma aprovação de equipe pendente.
                  </div>
                )}

                {/* SEÇÃO 4: ALERTAS DE ESTOQUE */}
                {(adminNotifTab === 'todas' || adminNotifTab === 'estoque') && (
                  <>
                    {visibleStockAlerts.length > 0 && (
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#64748b', marginTop: '0.15rem' }}>
                        Alertas de Estoque ({visibleStockAlerts.length})
                      </div>
                    )}
                    {visibleStockAlerts.map(item => {
                      const dismissKey = `stock-${item.id}-${item.quantity}`;
                      return (
                        <SwipeDismissCard key={dismissKey} onDismiss={() => dismissAdminNotif(dismissKey)}>
                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', padding: '0.8rem 0.9rem', borderRadius: '12px', background: '#ffffff', border: '1px solid #e2e8f0', borderLeft: `4px solid ${item.quantity <= 5 ? '#ef4444' : '#f59e0b'}`, boxSizing: 'border-box' }}
                          >
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <h4 style={{ margin: '0 0 0.15rem 0', color: '#0f172a', fontSize: '0.88rem', fontWeight: 700, wordBreak: 'break-word' }}>{item.name}</h4>
                              <p style={{ margin: 0, fontSize: '0.76rem', color: item.quantity <= 5 ? '#b91c1c' : '#b45309' }}>
                                {item.quantity <= 5 ? 'Estoque Crítico' : 'Estoque Baixo'} — <strong>{item.quantity} un.</strong>
                              </p>
                            </div>
                            <span style={{ fontSize: '0.66rem', fontWeight: 700, color: item.quantity <= 5 ? '#dc2626' : '#b45309', background: item.quantity <= 5 ? '#fee2e2' : '#fef3c7', padding: '0.2rem 0.5rem', borderRadius: '999px', flexShrink: 0 }}>
                              {item.quantity <= 5 ? 'CRÍTICO' : 'BAIXO'}
                            </span>
                            <button
                              type="button"
                              onClick={() => dismissAdminNotif(dismissKey)}
                              aria-label="Remover alerta"
                              style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px', flexShrink: 0, display: 'flex', alignItems: 'center' }}
                            >
                              <IconClose size={14} />
                            </button>
                          </div>
                        </SwipeDismissCard>
                      );
                    })}
                    {visibleStockAlerts.length === 0 && (adminNotifTab === 'estoque' || (adminNotifTab === 'todas' && visibleOnlineSales.length === 0 && visibleClientChats.length === 0 && pendingApprovals.length === 0)) && (
                      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.8rem 1rem', textAlign: 'center', color: '#64748b' }}>
                        <IconBell size={26} style={{ color: '#cbd5e1', marginBottom: '0.4rem' }} />
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#334155' }}>Tudo limpo por aqui</div>
                        <div style={{ fontSize: '0.76rem', marginTop: '0.2rem' }}>Novas vendas, mensagens de clientes e alertas de estoque aparecerão aqui e no seu celular.</div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* NF-e Detail Modal */}
      {selectedOrder && (
        <div className="modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="modal-content glass-panel" style={{ maxWidth: '900px', width: '95%' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header" style={{ borderBottom: '2px solid var(--primary-color)', paddingBottom: '1rem' }}>
              <h2 style={{ margin: 0, color: 'var(--primary-hover)' }}>Recebimento NF-e Nº {selectedOrder.document || 'S/N'}</h2>
              <button className="close-btn" onClick={() => setSelectedOrder(null)}>×</button>
            </div>
            
            <div className="nfe-detail-container">
              {/* Fornecedor */}
              <div>
                <div className="nfe-section-title">✓ Fornecedor</div>
                <div className="nfe-grid">
                  <div className="nfe-field">
                    <label>Razão Social</label>
                    <div className="nfe-value">{selectedOrder.supplier}</div>
                  </div>
                  <div className="nfe-field">
                    <label>CNPJ</label>
                    <div className="nfe-value">{selectedOrder.cnpj || 'Não informado'}</div>
                  </div>
                  <div className="nfe-field">
                    <label>Status Atual</label>
                    <div className="nfe-value" style={{ color: selectedOrder.status === 'Recebido' ? 'var(--success)' : 'var(--warning)' }}>
                      {selectedOrder.status}
                    </div>
                  </div>
                </div>
              </div>

              {/* Dados NF-e */}
              <div>
                <div className="nfe-section-title">Dados da NF-e Recebida</div>
                <div className="nfe-grid">
                  <div className="nfe-field">
                    <label>Número da NF-e</label>
                    <div className="nfe-value">{selectedOrder.document || 'S/N'}</div>
                  </div>
                  <div className="nfe-field">
                    <label>Data de Emissão</label>
                    <div className="nfe-value">{selectedOrder.issueDate ? new Date(selectedOrder.issueDate).toLocaleDateString('pt-BR') : 'N/A'}</div>
                  </div>
                  <div className="nfe-field">
                    <label>Valor Total da Nota Fiscal</label>
                    <div className="nfe-value" style={{ background: '#f8fafc', color: 'var(--text-primary)', fontWeight: 'bold' }}>
                      R$ {Number(selectedOrder.totalValue).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div>
                <div className="nfe-tabs">
                  <div className="nfe-tab active">Itens da NF-e</div>
                  <div className="nfe-tab">Transporte</div>
                  <div className="nfe-tab">Totais</div>
                </div>
                
                <div style={{ display: 'flex', gap: '2rem', marginBottom: '1rem', fontSize: '0.8rem' }}>
                  <span style={{ color: '#ef4444' }}>+ Cadastrar como novo produto</span>
                  <span style={{ color: '#16a34a' }}>✓ Associar a um produto existente</span>
                </div>

                <div className="table-container" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Código</th>
                        <th>Descrição do Produto</th>
                        <th>Quantidade</th>
                        <th>Valor Unitário</th>
                        <th>Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedOrder.products.map((p, i) => {
                        const exists = items.some(item => item.sku === p.sku);
                        const rowClass = exists ? 'table-row-assoc' : 'table-row-new';
                        return (
                          <tr key={i} className={rowClass}>
                            <td>{i + 1}</td>
                            <td>{p.sku}</td>
                            <td>{p.name}</td>
                            <td>{p.quantity}</td>
                            <td>R$ {Number(p.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                            <td>
                              {exists ? (
                                <span><span style={{color: '#16a34a'}}>✓</span> Associado com o produto {p.sku} - {p.name}</span>
                              ) : (
                                <span style={{color: '#ef4444'}}>+ Cadastrar como novo produto</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {selectedOrder.products.length === 0 && (
                        <tr>
                          <td colSpan="6" style={{ textAlign: 'center', padding: '1rem' }}>Nenhum item na nota.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Purchase Item Quantity Modal */}
      {purchaseItem && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2>Quantidade: {purchaseItem.name}</h2>
              <button className="close-btn" onClick={() => setPurchaseItem(null)}>×</button>
            </div>
            <div className="form-group" style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
              <label>Estoque disponível: {purchaseItem.quantity}</label>
              <input 
                type="number" 
                min="1" 
                max={purchaseItem.quantity}
                value={purchaseQuantity}
                onChange={e => {
                  let val = Number(e.target.value);
                  if (val > purchaseItem.quantity) val = purchaseItem.quantity;
                  if (val < 1) val = 1;
                  setPurchaseQuantity(val);
                }}
                style={{ fontSize: '2rem', textAlign: 'center', padding: '1rem', width: '100px', margin: '0 auto', display: 'block' }}
              />
            </div>
            <div className="form-actions" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn-secondary" onClick={() => setPurchaseItem(null)}>Cancelar</button>
              <button type="button" className="btn-primary" onClick={confirmAddToCart}><IconShoppingCart size={16} /> Adicionar ao Carrinho</button>
            </div>
          </div>
        </div>
      )}

      {/* Cart Modal */}
      {isCartOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><IconShoppingCart size={20} /> Seu Carrinho</h2>
              <button className="close-btn" onClick={() => setIsCartOpen(false)}>×</button>
            </div>
            
            <div style={{ maxHeight: '300px', overflowY: 'auto', marginBottom: '1.5rem' }}>
              {cart.length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>O carrinho está vazio.</p>
              ) : (
                <table style={{ width: '100%', fontSize: '0.9rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--glass-border)' }}>
                      <th style={{ textAlign: 'left', padding: '0.5rem' }}>Produto</th>
                      <th style={{ padding: '0.5rem' }}>Qtd</th>
                      <th style={{ padding: '0.5rem' }}>Subtotal</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((c, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                        <td style={{ padding: '0.5rem' }}>{c.name}</td>
                        <td style={{ textAlign: 'center' }}>{c.cartQuantity}</td>
                        <td style={{ textAlign: 'center' }}>R$ {(c.price * c.cartQuantity).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                        <td style={{ textAlign: 'center' }}>
                          <button style={{ color: 'red', background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setCart(cart.filter(item => item.sku !== c.sku))}>X</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {cart.length > 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.2rem', fontWeight: 'bold', marginBottom: '1.5rem' }}>
                  <span>Total:</span>
                  <span style={{ color: 'var(--primary-color)' }}>
                    R$ {cart.reduce((a,c) => a + (c.price * c.cartQuantity), 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                  </span>
                </div>
                <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                  <label>Forma de Pagamento</label>
                  <select value={checkoutMethod} onChange={e => setCheckoutMethod(e.target.value)} style={{ padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--glass-border)' }}>
                    <option value="PIX">PIX (5% de desconto)</option>
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                  </select>
                </div>
              </>
            )}

            <div className="form-actions" style={{ justifyContent: 'space-between' }}>
              <button 
                type="button" 
                className="btn-secondary" 
                style={{ background: '#25D366', color: 'white', border: 'none' }}
                onClick={() => window.open('https://wa.me/5586998113557?text=Olá,%20gostaria%20de%20falar%20com%20um%20vendedor!', '_blank')}
              >
                Falar com Vendedor (WhatsApp)
              </button>
              
              <div style={{ display: 'flex', gap: '1rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setIsCartOpen(false)}>Continuar Comprando</button>
                {cart.length > 0 && (
                  <button type="button" className="btn-primary" onClick={handleCheckout}>Finalizar Compra</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Profile Edit Modal */}
      {isProfileModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Editar Meu Perfil</h2>
              <button className="close-btn" onClick={() => setIsProfileModalOpen(false)}>×</button>
            </div>
            
            <div className="form-group">
                <label>Seu E-mail (Acesso)</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input 
                    type="email" 
                    value={currentUser.email || ''} 
                    disabled 
                    style={{ flex: 1, backgroundColor: '#f5f5f5', color: '#888' }} 
                  />
                  <button 
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      if (!currentUser.email) return;
                      try {
                        await sendPasswordResetEmail(auth, currentUser.email);
                        alert('Um e-mail para redefinição de senha foi enviado para ' + currentUser.email);
                      } catch (err) {
                        alert('Erro ao enviar e-mail: ' + err.message);
                      }
                    }}
                    style={{ padding: '0 15px', whiteSpace: 'nowrap' }}
                  >
                    Redefinir Senha
                  </button>
                </div>
              </div>
              <div className="form-group" style={{ marginTop: '1rem' }}>
                <label>Seu Nome</label>
              <input 
                type="text" 
                value={tempProfile.name}
                onChange={(e) => setTempProfile({...tempProfile, name: e.target.value})}
              />
            </div>

            <div className="form-group" style={{ marginTop: '1rem' }}>
              <label>Sua Função</label>
              <input
                type="text"
                value={currentUser.role || 'Vendedor'}
                disabled
                style={{ backgroundColor: '#f1f5f9', color: '#475569', fontWeight: 700, cursor: 'not-allowed' }}
              />
            </div>

            <div className="form-group" style={{ marginTop: '1rem' }}>
              <label>Nome da Empresa (Loja)</label>
              <input 
                type="text" 
                value={tempProfile.company}
                onChange={(e) => setTempProfile({...tempProfile, company: e.target.value})}
              />
            </div>

            <div className="form-group" style={{ marginTop: '1rem', marginBottom: '1.5rem' }}>
              <label>CNPJ da Empresa</label>
              <input 
                type="text" 
                placeholder="00.000.000/0000-00"
                value={tempProfile.companyCnpj}
                maxLength={18}
                onChange={(e) => {
                  let v = e.target.value.replace(/\D/g, '');
                  if (v.length > 14) v = v.slice(0, 14);
                  v = v.replace(/^(\d{2})(\d)/, '$1.$2');
                  v = v.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
                  v = v.replace(/\.(\d{3})(\d)/, '.$1/$2');
                  v = v.replace(/(\d{4})(\d)/, '$1-$2');
                  setTempProfile({...tempProfile, companyCnpj: v});
                }}
              />
            </div>
            
            <div className="form-actions">
              <button type="button" className="btn-secondary" onClick={() => setIsProfileModalOpen(false)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={isSavingProfile} onClick={() => handleSaveProfile(true)}>
                {isSavingProfile ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Deal (CRM) Modal */}
      {isDealModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel">
            <div className="modal-header">
              <h2>Nova Oportunidade de Venda</h2>
              <button className="close-btn" onClick={() => setIsDealModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAddDeal}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group">
                  <label>Cliente (Nome/Razão Social)</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="Ex: Maria Joaquina"
                    value={newDeal.client}
                    onChange={e => setNewDeal({...newDeal, client: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Telefone / WhatsApp</label>
                  <input 
                    type="text" 
                    placeholder="(00) 00000-0000"
                    value={newDeal.phone}
                    onChange={e => setNewDeal({...newDeal, phone: e.target.value})}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label>Título do Negócio</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="Ex: Venda de 10 Laptops"
                    value={newDeal.title}
                    onChange={e => setNewDeal({...newDeal, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Vendedor Responsável</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="Nome do vendedor"
                    value={newDeal.salesperson}
                    onChange={e => setNewDeal({...newDeal, salesperson: e.target.value})}
                  />
                </div>
              </div>
              
              <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1rem', borderRadius: '0.5rem', border: '1px solid var(--glass-border)', marginTop: '1rem' }}>
                <h4 style={{ margin: '0 0 1rem 0' }}>Adicionar Produtos da Venda</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <select
                    value={dealProduct.sku}
                    onChange={(e) => {
                      const selectedItem = items.find(i => i.sku === e.target.value);
                      if (selectedItem) {
                        setDealProduct({ ...dealProduct, sku: selectedItem.sku, name: selectedItem.name, price: selectedItem.price });
                      } else {
                        setDealProduct({ ...dealProduct, sku: '', name: '', price: 0 });
                      }
                    }}
                    style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box', background: 'white' }}
                  >
                    <option value="">Selecione um Produto...</option>
                    {items.map(item => (
                      <option key={item.id} value={item.sku}>{item.name} (SKU: {item.sku} - R$ {Number(item.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})})</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <input type="number" placeholder="Quantidade" value={dealProduct.quantity} onChange={e => setDealProduct({...dealProduct, quantity: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} min="1" />
                  <input type="number" step="0.01" placeholder="Valor de Venda Unit. (R$)" value={dealProduct.price} onChange={e => setDealProduct({...dealProduct, price: e.target.value})} style={{ padding: '0.5rem', border: '1px solid var(--glass-border)', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }} min="0" />
                </div>
                <button type="button" onClick={handleAddProductToDeal} style={{ width: '100%', background: 'var(--primary-color)', color: 'white', padding: '0.5rem', borderRadius: '0.25rem', border: 'none', cursor: 'pointer' }}>+ Incluir Produto na Venda</button>
              </div>

              {newDeal.products.length > 0 && (
                <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--glass-border)', borderRadius: '0.5rem', padding: '0.5rem', marginTop: '1rem' }}>
                  <table style={{ width: '100%', fontSize: '0.8rem' }}>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Qtd</th>
                        <th>Preço Unit.</th>
                        <th>Subtotal</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {newDeal.products.map((p, i) => (
                        <tr key={i}>
                          <td>{p.sku}</td>
                          <td>{p.quantity}</td>
                          <td>R$ {p.price}</td>
                          <td>R$ {(p.quantity * p.price).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                          <td><button type="button" onClick={() => handleRemoveProductFromDeal(i)} style={{ color: 'red', background: 'none', border: 'none', cursor: 'pointer' }}>X</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--glass-bg)', padding: '1rem', borderRadius: '0.5rem', border: '1px solid var(--glass-border)', marginTop: '1rem' }}>
                <span style={{ fontWeight: 'bold' }}>Valor Total da Oportunidade:</span>
                <span style={{ fontSize: '1.2rem', color: 'var(--primary-color)', fontWeight: 'bold' }}>R$ {newDeal.value.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={() => setIsDealModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary">Criar Oportunidade</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* NF-e Modal */}
      {/* NF-e Modal */}
      {isNfeModalOpen && selectedNfeDeal && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '800px', width: '95%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
              <div>
                <h2 style={{ margin: 0 }}>Emissão de NF-e</h2>
                <p style={{ margin: '0.25rem 0 0 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Nota Fiscal Eletrônica - Modelo 55</p>
              </div>
              <button className="close-btn" onClick={() => setIsNfeModalOpen(false)}>×</button>
            </div>
            {selectedNfeDeal.nfeEmitted ? (
              <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>✅</div>
                <h2 style={{ color: 'var(--success)', margin: '0 0 1rem 0' }}>Upload Concluído!</h2>
                <p style={{ color: 'var(--text-secondary)' }}>A Nota Fiscal Eletrônica desta venda foi anexada com sucesso.</p>
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '0.5rem', margin: '2rem 0' }}>
                  <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Arquivo anexado:</p>
                  <a href="#" style={{ margin: 0, fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--primary-color)', textDecoration: 'underline' }}>{selectedNfeDeal.nfeFile || 'nota_fiscal.pdf'}</a>
                </div>
                <button className="btn-primary" onClick={() => setIsNfeModalOpen(false)}>Fechar</button>
              </div>
            ) : (
              <form onSubmit={handleEmitNfe}>
                <div style={{ textAlign: 'center', padding: '2rem 0' }}>
                  <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📎</div>
                  <h3 style={{ marginBottom: '1rem' }}>Anexar Arquivo da Nota Fiscal</h3>
                  <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Faça o upload do arquivo PDF ou XML da NF-e referente a esta venda para que fique disponível no painel do cliente.</p>
                  
                  <div style={{ border: '2px dashed var(--glass-border)', padding: '3rem', borderRadius: '1rem', background: 'var(--background-color)', marginBottom: '2rem' }}>
                    <input type="file" id="nfe-upload" accept=".pdf,.xml" required style={{ display: 'none' }} />
                    <label htmlFor="nfe-upload" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ background: 'var(--primary-color)', color: 'white', padding: '0.75rem 1.5rem', borderRadius: '0.5rem', fontWeight: 'bold', marginBottom: '1rem' }}>Selecionar Arquivo</span>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Formatos suportados: .PDF, .XML</span>
                    </label>
                  </div>
                </div>

                <div className="form-actions" style={{ justifyContent: 'flex-end', gap: '1rem' }}>
                  <button type="button" className="btn-secondary" onClick={() => setIsNfeModalOpen(false)}>Cancelar</button>
                  <button type="submit" className="btn-primary" disabled={isEmitindoNfe} style={{ padding: '0.75rem 2rem', fontSize: '1.1rem', background: 'var(--success)', border: 'none' }}>
                    {isEmitindoNfe ? 'Fazendo Upload...' : 'Concluir Upload'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* NF-e List Modal */}
      {isNfeListModalOpen && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '800px', width: '95%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
              <div>
                <h2 style={{ margin: 0 }}>Minhas Notas Fiscais</h2>
                <p style={{ margin: '0.25rem 0 0 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Histórico de NF-es emitidas pelo sistema</p>
              </div>
              <button className="close-btn" onClick={() => setIsNfeListModalOpen(false)}>×</button>
            </div>

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Destinatário</th>
                    <th>Valor Total</th>
                    <th>Chave de Acesso</th>
                    <th>Status</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.filter(d => d.nfeEmitted).length > 0 ? (
                    deals.filter(d => d.nfeEmitted).map(deal => (
                      <tr key={deal.id}>
                        <td>{new Date(deal.date).toLocaleDateString('pt-BR')}</td>
                        <td>{deal.client}</td>
                        <td><strong>R$ {Number(deal.value).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</strong></td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {deal.chaveAcesso ? deal.chaveAcesso.replace(/(\d{4})/g, '$1 ').trim() : '3526 0900 ... 5500 1000'}
                        </td>
                        <td>
                          <span style={{ fontSize: '0.75rem', background: 'var(--success)', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '4px', fontWeight: 'bold' }}>
                            Autorizada
                          </span>
                        </td>
                        <td>
                          <button onClick={() => handleViewPdf(deal)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '1.2rem' }} title="Visualizar PDF">
                            📄
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>Nenhuma Nota Fiscal emitida ainda.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button className="btn-secondary" onClick={() => setIsNfeListModalOpen(false)}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {/* Expense Modal */}
      {isExpenseModalOpen && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><IconClipboardList size={20} /> Cadastrar Despesa</h2>
              <button className="close-btn" onClick={() => setIsExpenseModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAddExpense} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Descrição *</label>
                <input
                  className="input-primary"
                  placeholder="Ex: Fornecedor de Celulares, Conta de Luz..."
                  value={newExpense.description}
                  onChange={e => setNewExpense(prev => ({ ...prev, description: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Valor (R$) *</label>
                <input
                  className="input-primary"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0,00"
                  value={newExpense.amount}
                  onChange={e => setNewExpense(prev => ({ ...prev, amount: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Vencimento</label>
                <input
                  className="input-primary"
                  type="date"
                  value={newExpense.dueDate}
                  onChange={e => setNewExpense(prev => ({ ...prev, dueDate: e.target.value }))}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Status</label>
                <select
                  className="input-primary"
                  value={newExpense.status}
                  onChange={e => setNewExpense(prev => ({ ...prev, status: e.target.value }))}
                >
                  <option value="Pendente">⏳ Pendente</option>
                  <option value="Pago">✅ Pago</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" className="btn-secondary" style={{ flex: 1 }} onClick={() => setIsExpenseModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Salvar Despesa</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tracking Modal */}
      {trackingModal && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2>Atualizar Rastreamento</h2>
              <button className="close-btn" onClick={() => setTrackingModal(null)}>×</button>
            </div>
            
            <div style={{ marginBottom: '1.5rem', maxHeight: '200px', overflowY: 'auto', background: '#f5f5f5', padding: '1rem', borderRadius: '0.5rem' }}>
              <h4 style={{ margin: '0 0 0.5rem 0' }}>Histórico:</h4>
              {(() => {
                const deal = deals.find(d => d.id === trackingModal.dealId);
                const trackList = deal?.tracking || [];
                if(trackList.length === 0) return <p style={{ fontSize: '0.85rem', color: '#666' }}>Nenhuma atualização ainda.</p>;
                return trackList.map((t, i) => (
                  <div key={i} style={{ borderBottom: '1px solid #ddd', paddingBottom: '0.5rem', marginBottom: '0.5rem' }}>
                    <div style={{ fontSize: '0.75rem', color: '#999' }}>{new Date(t.date).toLocaleString('pt-BR')}</div>
                    <div style={{ fontSize: '0.85rem' }}>{t.msg}</div>
                  </div>
                ));
              })()}
            </div>

            <form onSubmit={handleAddTrackingMessage}>
              <div className="form-group">
                <label>Status Principal</label>
                <select 
                  value={trackingModal.status || 'Recebido'}
                  onChange={e => setTrackingModal({...trackingModal, status: e.target.value})}
                  style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid var(--glass-border)', marginBottom: '1rem', background: '#fff' }}
                >
                  <option value="Recebido">Recebido</option>
                  <option value="Preparando">Preparando</option>
                  <option value="Em Trânsito">Em Trânsito</option>
                  <option value="Entregue">Entregue</option>
                </select>
              </div>
              <div className="form-group">
                <label>Nova Atualização (Opcional)</label>
                <input 
                  type="text" 
                  placeholder="Ex: Saiu para entrega..."
                  value={trackingModal.msg || ''}
                  onChange={e => setTrackingModal({...trackingModal, msg: e.target.value})}
                />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={() => setTrackingModal(null)}>Cancelar</button>
                <button type="submit" className="btn-primary">Atualizar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Chat em Tela Cheia Opaca (Admin / Vendedor — App e Site) */}
      {internalChat && (() => {
        const deal = deals.find(d => d.id === internalChat.dealId);
        const messages = deal?.messages || [];
        return (
          <div
            style={{ position: 'fixed', inset: 0, width: '100%', maxWidth: '100vw', height: '100dvh', background: '#f1f5f9', zIndex: 1480, display: 'flex', flexDirection: 'column', padding: 0, margin: 0, overflow: 'hidden', boxSizing: 'border-box' }}
          >
            {/* Cabeçalho fixo */}
            <div style={{ background: '#ffffff', borderBottom: '1px solid #e2e8f0', padding: '0.75rem 0.85rem', flexShrink: 0, width: '100%', boxSizing: 'border-box' }}>
              <div style={{ maxWidth: '860px', width: '100%', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    onClick={() => setInternalChat(null)}
                    aria-label="Voltar"
                    style={{ width: '36px', height: '36px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc', color: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer', flexShrink: 0 }}
                  >
                    <IconArrowLeft size={18} />
                  </button>
                  <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #FF921C, #ECA427)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.9rem', flexShrink: 0 }}>
                    {(deal?.client || 'C').charAt(0).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {deal?.client || 'Cliente'}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      Protocolo #{internalChat.dealId.slice(-6)} · {deal?.shippingStatus || deal?.status || 'Atendimento'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Mensagens roláveis */}
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch', padding: '0.85rem', width: '100%', boxSizing: 'border-box' }}>
              <div style={{ maxWidth: '860px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {messages.length === 0 ? (
                  <div style={{ textAlign: 'center', color: '#64748b', marginTop: '3rem', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '2rem 1rem' }}>
                    <IconMessageCircle size={30} style={{ color: '#cbd5e1', marginBottom: '0.5rem' }} />
                    <div style={{ fontWeight: 700, color: '#334155' }}>Nenhuma mensagem ainda</div>
                    <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>Envie uma mensagem para o cliente abaixo — ele será notificado imediatamente!</div>
                  </div>
                ) : (
                  messages.map((m, i) => {
                    if (m.role === 'system') {
                      return (
                        <div key={i} style={{ textAlign: 'center', margin: '0.35rem auto', maxWidth: '90%' }}>
                          <span style={{ display: 'inline-block', background: '#e2e8f0', color: '#475569', fontSize: '0.73rem', fontWeight: 600, padding: '0.3rem 0.75rem', borderRadius: '999px' }}>
                            {m.text}
                          </span>
                        </div>
                      );
                    }
                    const isSeller = m.role === 'admin';
                    return (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: isSeller ? 'flex-end' : 'flex-start' }}>
                        <div style={{
                          background: isSeller ? '#FF921C' : '#ffffff',
                          color: isSeller ? '#ffffff' : '#0f172a',
                          padding: '0.75rem 0.95rem',
                          borderRadius: isSeller ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                          maxWidth: '82%',
                          border: isSeller ? 'none' : '1px solid #e2e8f0',
                          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)'
                        }}>
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, opacity: isSeller ? 0.9 : 0.7, marginBottom: '0.2rem' }}>
                            {isSeller ? `${m.sender || 'Você'} (Vendedor)` : `${m.sender || 'Cliente'} (Cliente)`}
                          </div>
                          <div style={{ fontSize: '0.92rem', lineHeight: 1.45, wordBreak: 'break-word' }}>
                            {m.text}
                          </div>
                          {m.attachment && (
                            <div style={{ marginTop: '0.5rem' }}>
                              <img src={m.attachment} alt="Anexo" style={{ maxWidth: '100%', borderRadius: '8px', maxHeight: '220px', display: 'block' }} />
                            </div>
                          )}
                          <div style={{ fontSize: '0.66rem', opacity: isSeller ? 0.85 : 0.55, textAlign: 'right', marginTop: '0.25rem' }}>
                            {m.date ? new Date(m.date).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Respostas rápidas + Campo de envio fixo */}
            <div style={{ background: '#ffffff', borderTop: '1px solid #e2e8f0', padding: '0.7rem 1rem calc(0.85rem + env(safe-area-inset-bottom, 0px))', flexShrink: 0 }}>
              <div style={{ maxWidth: '860px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', gap: '0.45rem', overflowX: 'auto', paddingBottom: '2px' }}>
                  {['Olá, como posso ajudar?', 'Seu pedido está em separação.', 'Produto em rota de entrega!', 'Obrigado pela compra!'].map((quickMsg, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setInternalChat({ ...internalChat, msg: quickMsg })}
                      style={{ flexShrink: 0, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '999px', padding: '0.35rem 0.75rem', fontSize: '0.76rem', fontWeight: 600, color: '#475569', cursor: 'pointer', whiteSpace: 'nowrap' }}
                    >
                      {quickMsg}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSendInternalMessage} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="text"
                    placeholder="Responder para o cliente..."
                    value={internalChat.msg}
                    onChange={e => setInternalChat({ ...internalChat, msg: e.target.value })}
                    style={{ flex: 1, padding: '0.72rem 1rem', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.94rem', outline: 'none' }}
                  />
                  <button type="submit" className="btn-primary" style={{ borderRadius: '12px', padding: '0.72rem 1.25rem', fontWeight: 700, flexShrink: 0 }}>
                    Enviar
                  </button>
                </form>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal PIX direto na tela para Ativação / Upgrade de Pacote GESTE */}
      {planPixPayment && (
        <div
          className="modal-overlay"
          style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.62)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 1400 }}
        >
          <div className="modal-content glass-panel" style={{ maxWidth: '420px', width: '100%', textAlign: 'center', background: '#ffffff', borderRadius: '18px', padding: '1.5rem' }}>
            <div className="modal-header" style={{ marginBottom: '0.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                Ativar {planPixPayment.targetPlan.name} via PIX
              </h2>
              <button className="close-btn" onClick={() => setPlanPixPayment(null)}>×</button>
            </div>
            <p style={{ margin: '0 0 1rem', fontSize: '0.86rem', color: '#475569', lineHeight: 1.45 }}>
              Escaneie o QR Code ou copie o código PIX para pagar{' '}
              <strong style={{ color: '#0f172a' }}>R$ {planPixPayment.total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>{' '}
              ({planPixPayment.billingMode === 'monthly' ? 'Plano Mensal' : 'Licença Completa'}).
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', background: '#ffffff', padding: '0.9rem', borderRadius: '16px', border: '1px solid #e2e8f0', margin: '0 auto 1rem', width: 'fit-content', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' }}>
              <img src={`data:image/png;base64,${planPixPayment.qrCodeBase64}`} alt="QR Code PIX" style={{ width: '216px', height: '216px', display: 'block' }} />
            </div>
            <div style={{ textAlign: 'left', marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', marginBottom: '0.35rem' }}>PIX Copia e Cola:</div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  type="text"
                  readOnly
                  value={planPixPayment.qrCode}
                  style={{ flex: 1, padding: '0.55rem 0.7rem', fontSize: '0.78rem', borderRadius: '9px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a' }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '0.55rem 0.9rem', borderRadius: '9px', whiteSpace: 'nowrap' }}
                  onClick={() => {
                    navigator.clipboard?.writeText(planPixPayment.qrCode).catch(() => {});
                    alert('Código PIX copiado!');
                  }}
                >
                  Copiar
                </button>
              </div>
            </div>
            <div style={{ background: '#fff7ed', border: '1px solid rgba(255,146,28,0.28)', borderRadius: '10px', padding: '0.65rem 0.85rem', fontSize: '0.8rem', color: '#9a3412', fontWeight: 600 }}>
              Aguardando confirmação automática... Assim que pagar, o pacote libera na hora!
            </div>
          </div>
        </div>
      )}

      {/* Birthday Message Modal */}
      {isBirthdayMessageModalOpen && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Configurar Mensagem de Aniversário</h2>
              <button className="close-btn" onClick={() => setIsBirthdayMessageModalOpen(false)}>×</button>
            </div>
            <div className="form-group">
              <label>Desconto (%)</label>
              <input 
                type="number" 
                value={birthdayDiscount} 
                onChange={(e) => setBirthdayDiscount(e.target.value)} 
                min="1" max="100" 
              />
            </div>
            <div className="form-group" style={{ marginBottom: '1.5rem' }}>
              <label>Template da Mensagem (WhatsApp)</label>
              <textarea 
                rows="4" 
                value={birthdayMessageTemplate}
                onChange={(e) => setBirthdayMessageTemplate(e.target.value)}
                style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid var(--glass-border)' }}
              />
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.5rem 0 0 0' }}>
                Variáveis disponíveis: {'{nome}'}, {'{cupom}'}, {'{desconto}'}
              </p>
            </div>
            <button className="btn-primary" onClick={() => setIsBirthdayMessageModalOpen(false)} style={{ width: '100%' }}>
              Salvar Modelo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;


