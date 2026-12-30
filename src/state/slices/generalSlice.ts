import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { Location } from "./userSlice";

export type UserRole = "business" | "customer" | "staff" | null;

export interface SearchState {
  search: string;
  serviceId: number | null;
  businessId: string;
  businessName: string;
  businessLocationName: string;
  serviceName?: string;
  businessLogoUrl?: string;
}

export interface SearchReturnFromSearch2 {
  search: string;
  serviceId: number | null;
  serviceName: string;
}

export interface AdditionalServiceItem {
  id: number;
  name: string;
  price: string;
  ai_requests: number | null;
  appleProductId?: string | null;
  app_store_product_id?: string | null;
  type: string;
  active: boolean;
  createdAt: string;
}

const initialSearchState: SearchState = {
  search: "",
  serviceId: null,
  businessId: "",
  businessName: "",
  businessLocationName: "",
  businessLogoUrl: "",
};

function isSameLocation(a: Location, b: Location): boolean {
  return (
    a.lat === b.lat &&
    a.long === b.long &&
    (a.locationName ?? null) === (b.locationName ?? null) &&
    (a.countryName ?? null) === (b.countryName ?? null) &&
    (a.cityName ?? null) === (b.cityName ?? null) &&
    (a.countryCode ?? null) === (b.countryCode ?? null) &&
    (a.zipCode ?? null) === (b.zipCode ?? null)
  );
}

export interface ModeSwitchAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeneralState {
  theme: "light" | "dark" | "blue";
  themeType: "default" | "system";
  language: string;
  registerEmail: string | null; // Saved email after registration
  savedPassword: string | null; // Saved password if user checked "save password"
  actionLoader: boolean; // Global action loader state
  actionLoaderTitle: string; // Title to display with action loader
  locationLoading: boolean; // Location loading state
  role: UserRole; // Selected user role
  isVisitFirst: boolean; // Track if it's the first visit
  selectedDate: string | null; // Selected date for viewing appointments (ISO string format)
  searchState: SearchState; // Search filters (search, serviceId, business, etc.)
  guestModeModalVisible: boolean; // Guest mode modal visibility state
  isFirstShowTryOn: boolean; // Track if first show try-on has been displayed
  /** User has dismissed the first-time reels swipe guide (persisted) */
  hasSeenReelsSwipeGuide: boolean;
  /** User has dismissed the first-time Edit Photo (crop) guide — device-level, kept on logout */
  hasSeenPhotoEditorGuide: boolean;
  aiHairTryOnConsentAccepted: boolean; // User accepted AI Hair Try-On data sharing consent
  aiChatDataConsentAccepted: boolean; // User accepted AI chat data sharing with third-party AI
  aiVoiceDataConsentAccepted: boolean; // User accepted AI voice receptionist data sharing
  currentLocation: Location; // Current location (lat, long, locationName)
  recentLocations: Location[]; // Recent locations (persisted)
  recentSearches: SearchState[]; // Recent searches as objects (persisted, max 4)
  searchReturnFromSearch2: SearchReturnFromSearch2 | null; // When search2 returns to search screen (not persisted)
  aiService: AdditionalServiceItem[] | null; // Additional services by type (not persisted)
  tryOnBannerDismissed: boolean; // User closed try-on banner this session (not persisted, reset on app open)
  // Full image modal (not persisted)
  fullImageModalVisible: boolean;
  fullImageModalImages: string[];
  fullImageModalInitialIndex: number;
  // Chat contacts list (not persisted) – used by chat tab and layout socket
  chatContacts: ChatContactItem[];
  chatContactsPage: number;
  chatContactsLastPage: number;
  chatContactsLoading: boolean;
  chatContactsRefreshing: boolean;
  chatContactsLoadingMore: boolean;
  businessPlansModalVisible: boolean;
  /** When true, BusinessPlansModal shows only Business plans (Solo → Business upgrade). */
  businessPlansModalBusinessOnly: boolean;
  stripeConnectModalVisible: boolean;
  /** Business ↔ customer mode switch (opened from the header logo) */
  modeSwitchModalVisible: boolean;
  /** Window rect of the logo chevron the mode menu hangs from */
  modeSwitchAnchor: ModeSwitchAnchor | null;
  /** Customer "Enable location" popup is open (other popups wait for it) */
  locationPromptVisible: boolean;
  /** After Create from Stripe congrats — don't auto-open business plans this session */
  suppressBusinessPlansAutoOpen: boolean;
  /** After Solo/Business plan purchase success; not persisted */
  businessPlanPurchasedCongratsVisible: boolean;
  /** After AI Hair Try-On purchase success; not persisted */
  tryOnPurchaseSuccessModalVisible: boolean;
  /** Where purchase started — controls congrats CTA (explore navigates, tools just closes) */
  tryOnPurchaseSuccessSource: "explore" | "tools" | null;
  /** Full-screen Remote Config gates (not persisted) — hide other modals while true */
  maintenanceModeActive: boolean;
  forceUpdateActive: boolean;
  /** When user selects images from AI Results to attach to booking (not persisted) */
  bookingTryOnImageUrls: string[];
  /** When opening AI Results from booking, pre-select these URLs (intersection with result) */
  bookingTryOnPreselectedUrls: string[];
  /** Per-jobId selected try-on URLs so reopening same result restores selection */
  bookingTryOnSelectionByJobId: Record<string, string[]>;
  /** When user selects images from AI Results to attach to chat (not persisted) */
  chatAttachmentUrls: string[];
  /** When opening AI Results from chat, pre-select these URLs (current chat attachments) */
  chatTryOnPreselectedUrls: string[];
  /** Setup/growth reminder keys the user has dismissed (persisted) */
  dismissedSetupReminders: string[];
  /**
   * Gold-frame buttons tapped once, by "role:userId" (persisted, kept across
   * logout so the glow doesn't come back on the next login)
   */
  goldTapped: Record<string, string[]>;
  /**
   * Profile page tiles in the order the user dragged them to, by "role:userId"
   * (persisted copy of the server's). Missing = the default order.
   */
  tileOrder: Record<string, string[]>;
  /** "role:userId" of the orders the server doesn't have yet (persisted) */
  unsavedTileOrders: string[];
}

export interface ChatContactItem {
  id: string;
  name: string;
  message: string;
  timeLabel: string;
  createdAt: string;
  isHighlighted?: boolean;
  /** Unread messages for this contact only (from contacts API unread_count) */
  unreadCount?: number;
  image: string;
}

const initialState: GeneralState = {
  theme: "light",
  themeType: "default",
  language: "en",
  registerEmail: null,
  savedPassword: null,
  actionLoader: false,
  actionLoaderTitle: "",
  locationLoading: false,
  role: null,
  isVisitFirst: true,
  selectedDate: null,
  searchState: initialSearchState,
  guestModeModalVisible: false,
  isFirstShowTryOn: false,
  hasSeenReelsSwipeGuide: false,
  hasSeenPhotoEditorGuide: false,
  aiHairTryOnConsentAccepted: false,
  aiChatDataConsentAccepted: false,
  aiVoiceDataConsentAccepted: false,
  currentLocation: {
    lat: null,
    long: null,
    locationName: null,
    countryName: null,
    cityName: null,
    countryCode: null,
    zipCode: null,
  },
  recentLocations: [],
  recentSearches: [],
  searchReturnFromSearch2: null,
  aiService: null,
  tryOnBannerDismissed: false,
  fullImageModalVisible: false,
  fullImageModalImages: [],
  fullImageModalInitialIndex: 0,
  chatContacts: [],
  chatContactsPage: 1,
  chatContactsLastPage: 1,
  chatContactsLoading: true,
  chatContactsRefreshing: false,
  chatContactsLoadingMore: false,
  businessPlansModalVisible: false,
  businessPlansModalBusinessOnly: false,
  stripeConnectModalVisible: false,
  modeSwitchModalVisible: false,
  modeSwitchAnchor: null,
  locationPromptVisible: false,
  suppressBusinessPlansAutoOpen: false,
  businessPlanPurchasedCongratsVisible: false,
  tryOnPurchaseSuccessModalVisible: false,
  tryOnPurchaseSuccessSource: null,
  maintenanceModeActive: false,
  forceUpdateActive: false,
  bookingTryOnImageUrls: [],
  bookingTryOnPreselectedUrls: [],
  bookingTryOnSelectionByJobId: {},
  chatAttachmentUrls: [],
  chatTryOnPreselectedUrls: [],
  dismissedSetupReminders: [],
  goldTapped: {},
  tileOrder: {},
  unsavedTileOrders: [],
};

const generalSlice = createSlice({
  name: "general",
  initialState,
  reducers: {
    resetGeneral: () => initialState,
    setTheme(state, action: PayloadAction<"light" | "dark" | "blue">) {
      state.theme = action.payload;
    },
    setThemeType(state, action: PayloadAction<"default" | "system">) {
      state.themeType = action.payload;
    },
    setLanguage(state, action: PayloadAction<string>) {
      state.language = action.payload;
    },

    setRegisterEmail(state, action: PayloadAction<string>) {
      state.registerEmail = action.payload;
    },
    setSavedPassword(state, action: PayloadAction<string | null>) {
      state.savedPassword = action.payload;
    },
    setActionLoader(state, action: PayloadAction<boolean>) {
      state.actionLoader = action.payload;
    },
    setActionLoaderTitle(state, action: PayloadAction<string>) {
      state.actionLoaderTitle = action.payload;
    },
    setLocationLoading(state, action: PayloadAction<boolean>) {
      state.locationLoading = action.payload;
    },
    setRole(state, action: PayloadAction<UserRole>) {
      state.role = action.payload;
    },
    setIsVisitFirst(state, action: PayloadAction<boolean>) {
      state.isVisitFirst = action.payload;
    },
    setSelectedDate(state, action: PayloadAction<string | null>) {
      state.selectedDate = action.payload;
    },
    clearSelectedDate(state) {
      state.selectedDate = null;
    },
    setSearchState(state, action: PayloadAction<SearchState>) {
      state.searchState = action.payload;
    },
    clearSearchState(state) {
      state.searchState = { ...initialSearchState };
    },
    setSearchReturnFromSearch2(
      state,
      action: PayloadAction<SearchReturnFromSearch2>,
    ) {
      state.searchReturnFromSearch2 = action.payload;
    },
    clearSearchReturnFromSearch2(state) {
      state.searchReturnFromSearch2 = null;
    },
    setAiService(state, action: PayloadAction<AdditionalServiceItem[] | null>) {
      state.aiService = action.payload;
    },
    setTryOnBannerDismissed(state, action: PayloadAction<boolean>) {
      state.tryOnBannerDismissed = action.payload;
    },
    openFullImageModal(
      state,
      action: PayloadAction<{ images: string[]; initialIndex?: number }>,
    ) {
      const { images, initialIndex = 0 } = action.payload;
      if (!images?.length) return;
      state.fullImageModalVisible = true;
      state.fullImageModalImages = images;
      state.fullImageModalInitialIndex = Math.min(
        Math.max(0, initialIndex),
        Math.max(0, images.length - 1),
      );
    },
    closeFullImageModal(state) {
      state.fullImageModalVisible = false;
      state.fullImageModalImages = [];
      state.fullImageModalInitialIndex = 0;
    },
    setChatContacts(state, action: PayloadAction<ChatContactItem[]>) {
      state.chatContacts = action.payload;
    },
    setChatContactsMeta(
      state,
      action: PayloadAction<{ page: number; lastPage: number }>,
    ) {
      state.chatContactsPage = action.payload.page;
      state.chatContactsLastPage = action.payload.lastPage;
    },
    setChatContactsLoading(state, action: PayloadAction<boolean>) {
      state.chatContactsLoading = action.payload;
    },
    setChatContactsRefreshing(state, action: PayloadAction<boolean>) {
      state.chatContactsRefreshing = action.payload;
    },
    setChatContactsLoadingMore(state, action: PayloadAction<boolean>) {
      state.chatContactsLoadingMore = action.payload;
    },
    appendChatContacts(state, action: PayloadAction<ChatContactItem[]>) {
      state.chatContacts = [...state.chatContacts, ...action.payload];
    },
    resetChatContacts(state) {
      state.chatContacts = [];
      state.chatContactsPage = 1;
      state.chatContactsLastPage = 1;
      state.chatContactsLoading = false;
      state.chatContactsRefreshing = false;
      state.chatContactsLoadingMore = false;
    },
    setGuestModeModalVisible(state, action: PayloadAction<boolean>) {
      state.guestModeModalVisible = action.payload;
    },
    setBusinessPlansModalVisible(state, action: PayloadAction<boolean>) {
      state.businessPlansModalVisible = action.payload;
      if (!action.payload) {
        state.businessPlansModalBusinessOnly = false;
      }
    },
    setBusinessPlansModalBusinessOnly(state, action: PayloadAction<boolean>) {
      state.businessPlansModalBusinessOnly = action.payload;
    },
    setStripeConnectModalVisible(state, action: PayloadAction<boolean>) {
      state.stripeConnectModalVisible = action.payload;
    },
    setModeSwitchModalVisible(state, action: PayloadAction<boolean>) {
      state.modeSwitchModalVisible = action.payload;
    },
    setModeSwitchAnchor(state, action: PayloadAction<ModeSwitchAnchor | null>) {
      state.modeSwitchAnchor = action.payload;
    },
    setLocationPromptVisible(state, action: PayloadAction<boolean>) {
      state.locationPromptVisible = action.payload;
    },
    setSuppressBusinessPlansAutoOpen(state, action: PayloadAction<boolean>) {
      state.suppressBusinessPlansAutoOpen = action.payload;
    },
    setBusinessPlanPurchasedCongratsVisible(
      state,
      action: PayloadAction<boolean>,
    ) {
      state.businessPlanPurchasedCongratsVisible = action.payload;
    },
    setTryOnPurchaseSuccessModalVisible(
      state,
      action: PayloadAction<
        | boolean
        | { visible: boolean; source?: "explore" | "tools" }
      >,
    ) {
      if (typeof action.payload === "boolean") {
        state.tryOnPurchaseSuccessModalVisible = action.payload;
        if (!action.payload) {
          state.tryOnPurchaseSuccessSource = null;
        }
        return;
      }
      state.tryOnPurchaseSuccessModalVisible = action.payload.visible;
      if (!action.payload.visible) {
        state.tryOnPurchaseSuccessSource = null;
      } else if (action.payload.source) {
        state.tryOnPurchaseSuccessSource = action.payload.source;
      }
    },
    setTryOnPurchaseSuccessSource(
      state,
      action: PayloadAction<"explore" | "tools" | null>,
    ) {
      state.tryOnPurchaseSuccessSource = action.payload;
    },
    setMaintenanceModeActive(state, action: PayloadAction<boolean>) {
      state.maintenanceModeActive = action.payload;
      if (action.payload) {
        state.stripeConnectModalVisible = false;
        state.businessPlansModalVisible = false;
        state.businessPlansModalBusinessOnly = false;
        state.guestModeModalVisible = false;
        state.fullImageModalVisible = false;
        state.tryOnPurchaseSuccessModalVisible = false;
        state.tryOnPurchaseSuccessSource = null;
        state.businessPlanPurchasedCongratsVisible = false;
        state.actionLoader = false;
      }
    },
    setForceUpdateActive(state, action: PayloadAction<boolean>) {
      state.forceUpdateActive = action.payload;
      if (action.payload) {
        state.stripeConnectModalVisible = false;
        state.businessPlansModalVisible = false;
        state.businessPlansModalBusinessOnly = false;
        state.guestModeModalVisible = false;
        state.fullImageModalVisible = false;
        state.tryOnPurchaseSuccessModalVisible = false;
        state.tryOnPurchaseSuccessSource = null;
        state.businessPlanPurchasedCongratsVisible = false;
        state.actionLoader = false;
      }
    },
    setBookingTryOnImageUrls(state, action: PayloadAction<string[]>) {
      state.bookingTryOnImageUrls = action.payload;
    },
    clearBookingTryOnImageUrls(state) {
      state.bookingTryOnImageUrls = [];
    },
    setBookingTryOnPreselectedUrls(state, action: PayloadAction<string[]>) {
      state.bookingTryOnPreselectedUrls = action.payload;
    },
    clearBookingTryOnPreselectedUrls(state) {
      state.bookingTryOnPreselectedUrls = [];
    },
    setChatAttachmentUrls(state, action: PayloadAction<string[]>) {
      state.chatAttachmentUrls = action.payload;
    },
    clearChatAttachmentUrls(state) {
      state.chatAttachmentUrls = [];
    },
    setChatTryOnPreselectedUrls(state, action: PayloadAction<string[]>) {
      state.chatTryOnPreselectedUrls = action.payload;
    },
    clearChatTryOnPreselectedUrls(state) {
      state.chatTryOnPreselectedUrls = [];
    },
    dismissSetupReminder(state, action: PayloadAction<string>) {
      if (!state.dismissedSetupReminders.includes(action.payload)) {
        state.dismissedSetupReminders = [
          ...state.dismissedSetupReminders,
          action.payload,
        ];
      }
    },
    resetSetupReminders(state) {
      state.dismissedSetupReminders = [];
    },
    markGoldTapped(
      state,
      action: PayloadAction<{ owner: string; key: string }>,
    ) {
      const { owner, key } = action.payload;
      const tapped = state.goldTapped?.[owner] ?? [];
      if (tapped.includes(key)) return;
      state.goldTapped = { ...state.goldTapped, [owner]: [...tapped, key] };
    },
    /** Logout: write the kept taps back after the persist purge */
    setGoldTapped(state, action: PayloadAction<Record<string, string[]>>) {
      state.goldTapped = action.payload;
    },
    /** Profile tiles were dragged into a new order */
    setTileOrder(
      state,
      action: PayloadAction<{ owner: string; keys: string[] }>,
    ) {
      const { owner, keys } = action.payload;
      state.tileOrder = { ...state.tileOrder, [owner]: keys };
      if (!state.unsavedTileOrders?.includes(owner)) {
        state.unsavedTileOrders = [...(state.unsavedTileOrders ?? []), owner];
      }
    },
    /** The server has this order, unless the user dragged again meanwhile */
    markTileOrderSaved(
      state,
      action: PayloadAction<{ owner: string; keys: string[] }>,
    ) {
      const { owner, keys } = action.payload;
      if (state.tileOrder?.[owner]?.join() !== keys.join()) return;
      state.unsavedTileOrders = (state.unsavedTileOrders ?? []).filter(
        (item) => item !== owner,
      );
    },
    /** Orders from the server; null = never changed, so the default order */
    setLoadedTileOrders(
      state,
      action: PayloadAction<Record<string, string[] | null>>,
    ) {
      const next = { ...state.tileOrder };
      Object.entries(action.payload).forEach(([owner, keys]) => {
        if (keys) next[owner] = keys;
        else delete next[owner];
      });
      state.tileOrder = next;
    },
    setBookingTryOnSelectionForJob(
      state,
      action: PayloadAction<{ jobId: string; urls: string[] }>,
    ) {
      const { jobId, urls } = action.payload;
      if (!state.bookingTryOnSelectionByJobId) {
        state.bookingTryOnSelectionByJobId = {};
      }
      state.bookingTryOnSelectionByJobId[jobId] = urls;
    },
    setIsFirstShowTryOn(state, action: PayloadAction<boolean>) {
      state.isFirstShowTryOn = action.payload;
    },
    setHasSeenReelsSwipeGuide(state, action: PayloadAction<boolean>) {
      state.hasSeenReelsSwipeGuide = action.payload;
    },
    setHasSeenPhotoEditorGuide(state, action: PayloadAction<boolean>) {
      state.hasSeenPhotoEditorGuide = action.payload;
    },
    setAiHairTryOnConsentAccepted(state, action: PayloadAction<boolean>) {
      state.aiHairTryOnConsentAccepted = action.payload;
    },
    setAiChatDataConsentAccepted(state, action: PayloadAction<boolean>) {
      state.aiChatDataConsentAccepted = action.payload;
    },
    setAiVoiceDataConsentAccepted(state, action: PayloadAction<boolean>) {
      state.aiVoiceDataConsentAccepted = action.payload;
    },
    setCurrentLocation(state, action: PayloadAction<Location>) {
      state.currentLocation = action.payload;
    },
    addToRecentLocations(state, action: PayloadAction<Location>) {
      const loc = action.payload;
      const idx = state.recentLocations.findIndex((r) =>
        isSameLocation(r, loc),
      );
      if (idx >= 0) {
        state.recentLocations.splice(idx, 1);
      }
      state.recentLocations.unshift(loc);
      // Keep only the latest 5 recent locations
      if (state.recentLocations.length > 5) {
        state.recentLocations = state.recentLocations.slice(0, 5);
      }
    },
    addToRecentSearches(state, action: PayloadAction<SearchState>) {
      const item = action.payload;
      if (!item.search.trim()) return;
      const itemSearch = (item.search ?? "").toLowerCase();
      // If this is a business, remove any existing entry with same businessId (dedupe)
      if (item.businessId?.trim()) {
        const bizIdx = state.recentSearches.findIndex((s) => {
          const existing = typeof s === "string" ? null : (s as SearchState);
          return existing?.businessId === item.businessId;
        });
        if (bizIdx >= 0) {
          state.recentSearches.splice(bizIdx, 1);
        }
      }
      // For non-business or when no duplicate business: dedupe by search + serviceId
      if (!item.businessId?.trim()) {
        const idx = state.recentSearches.findIndex((s) => {
          const searchStr =
            typeof s === "string" ? s : ((s as SearchState).search ?? "");
          const sid =
            typeof s === "string" ? null : ((s as SearchState).serviceId ?? null);
          return (
            searchStr.toLowerCase() === itemSearch &&
            sid === (item.serviceId ?? null)
          );
        });
        if (idx >= 0) {
          state.recentSearches.splice(idx, 1);
        }
      }
      state.recentSearches.unshift({ ...item });
      if (state.recentSearches.length > 4) {
        state.recentSearches = state.recentSearches.slice(0, 4);
      }
    },
    clearCurrentLocation(state) {
      state.currentLocation = {
        lat: null,
        long: null,
        locationName: null,
        countryName: null,
        cityName: null,
        countryCode: null,
        zipCode: null,
      };
    },
    clearGeneral(state) {
      state.theme = initialState.theme;
      state.themeType = initialState.themeType;
      // language is kept on logout: it's the phone user's choice, not the account's
      // state.registerEmail = initialState.registerEmail;
      // state.savedPassword = initialState.savedPassword;
      state.actionLoader = initialState.actionLoader;
      state.actionLoaderTitle = initialState.actionLoaderTitle;
      state.locationLoading = initialState.locationLoading;
      state.role = initialState.role;
      // state.isVisitFirst = initialState.isVisitFirst;
      state.selectedDate = initialState.selectedDate;
      state.searchState = initialState.searchState;
      state.guestModeModalVisible = initialState.guestModeModalVisible;
      // state.isFirstShowTryOn = initialState.isFirstShowTryOn;
      // state.hasSeenReelsSwipeGuide = false;
      state.currentLocation = initialState.currentLocation;
      state.recentLocations = initialState.recentLocations;
      state.recentSearches = initialState.recentSearches;
      state.searchReturnFromSearch2 = null;
      state.aiService = null;
      state.tryOnBannerDismissed = false;
      state.fullImageModalVisible = false;
      state.fullImageModalImages = [];
      state.fullImageModalInitialIndex = 0;
      state.chatContacts = [];
      state.chatContactsPage = 1;
      state.chatContactsLastPage = 1;
      state.chatContactsLoading = false;
      state.chatContactsRefreshing = false;
      state.chatContactsLoadingMore = false;
      state.businessPlansModalVisible = false;
      state.businessPlansModalBusinessOnly = false;
      state.stripeConnectModalVisible = false;
      state.modeSwitchModalVisible = false;
      state.modeSwitchAnchor = null;
      state.locationPromptVisible = false;
      state.suppressBusinessPlansAutoOpen = false;
      state.tryOnPurchaseSuccessModalVisible = false;
      state.tryOnPurchaseSuccessSource = null;
      state.businessPlanPurchasedCongratsVisible = false;
      state.maintenanceModeActive = false;
      state.forceUpdateActive = false;
      state.bookingTryOnImageUrls = [];
      state.bookingTryOnPreselectedUrls = [];
      state.bookingTryOnSelectionByJobId = {};
      state.chatAttachmentUrls = [];
      state.chatTryOnPreselectedUrls = [];
      state.dismissedSetupReminders = [];
      state.tileOrder = {};
      state.unsavedTileOrders = [];
    },
  },
});
export const {
  setTheme,
  setThemeType,
  setLanguage,
  setRegisterEmail,
  setSavedPassword,
  setActionLoader,
  setActionLoaderTitle,
  setLocationLoading,
  setRole,
  setIsVisitFirst,
  setSelectedDate,
  clearSelectedDate,
  setSearchState,
  clearSearchState,
  setSearchReturnFromSearch2,
  clearSearchReturnFromSearch2,
  setAiService,
  setTryOnBannerDismissed,
  openFullImageModal,
  closeFullImageModal,
  setGuestModeModalVisible,
  setBusinessPlansModalVisible,
  setBusinessPlansModalBusinessOnly,
  setStripeConnectModalVisible,
  setModeSwitchModalVisible,
  setLocationPromptVisible,
  setModeSwitchAnchor,
  setSuppressBusinessPlansAutoOpen,
  setBusinessPlanPurchasedCongratsVisible,
  setTryOnPurchaseSuccessModalVisible,
  setTryOnPurchaseSuccessSource,
  setMaintenanceModeActive,
  setForceUpdateActive,
  setBookingTryOnImageUrls,
  clearBookingTryOnImageUrls,
  setBookingTryOnPreselectedUrls,
  clearBookingTryOnPreselectedUrls,
  setChatAttachmentUrls,
  clearChatAttachmentUrls,
  setChatTryOnPreselectedUrls,
  clearChatTryOnPreselectedUrls,
  setBookingTryOnSelectionForJob,
  dismissSetupReminder,
  markGoldTapped,
  setGoldTapped,
  setTileOrder,
  markTileOrderSaved,
  setLoadedTileOrders,
  resetSetupReminders,
  setIsFirstShowTryOn,
  setHasSeenReelsSwipeGuide,
  setHasSeenPhotoEditorGuide,
  setAiHairTryOnConsentAccepted,
  setAiChatDataConsentAccepted,
  setAiVoiceDataConsentAccepted,
  setCurrentLocation,
  addToRecentLocations,
  addToRecentSearches,
  clearCurrentLocation,
  resetGeneral,
  clearGeneral,
  setChatContacts,
  setChatContactsMeta,
  setChatContactsLoading,
  setChatContactsRefreshing,
  setChatContactsLoadingMore,
  appendChatContacts,
  resetChatContacts,
} = generalSlice.actions;
export default generalSlice.reducer;
