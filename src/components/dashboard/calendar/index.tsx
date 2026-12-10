import React, {
  useMemo,
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Pressable,
  GestureResponderEvent,
  PixelRatio,
} from "react-native";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
  heightScale,
  iconScale,
} from "@/src/theme/dimensions";
import DashboardHeader from "@/src/components/DashboardHeader";
import { MaterialIcons, Feather, Ionicons } from "@expo/vector-icons";
import TimePickerModal from "@/src/components/timePickerModal";
import EarningsStaffPickerModal, {
  type StaffPickerRow,
} from "@/src/components/earningsStaffPickerModal";
import type { StaffIdFilter } from "@/src/types/businessEarnings";
import {
  getOwnBusinessIds,
  isSoloSubscription,
} from "@/src/state/slices/userSlice";
import dayjs from "dayjs";
import weekOfYear from "dayjs/plugin/weekOfYear";
import isoWeek from "dayjs/plugin/isoWeek";
import "dayjs/locale/ar";
import "dayjs/locale/fr";
import "dayjs/locale/es";
import "dayjs/locale/de";
import "dayjs/locale/ja";

import { ApiService } from "@/src/services/api";
import {
  findBreakConflictingAppointments,
  findDefaultBreakEnd,
  findNextAvailableBreakStart,
  getAppointmentsForDay,
  isValidBreakEndSlot,
  isValidBreakStartSlot,
  isTimeSlotInsideBookedPeriod,
  setMinutesOnDay,
} from "@/src/utils/appointmentLeaveConflict";
import {
  formatLeaveDateDisplay,
  formatLeaveTimeDisplay,
  leaveBadgeLabelKey,
  leaveCoversDay,
  sortClosuresFirst,
  timeToMinutes,
  toApiTime,
} from "@/src/utils/leaveDateTime";
import {
  appointmentsEndpoints,
  staffEndpoints,
} from "@/src/services/endpoints";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import CheckInCalendarBar from "@/src/components/checkIn/CheckInCalendarBar";
import {
  hasOpenCheckedInRequest,
  subscribeOpenCheckedInRequest,
} from "@/src/services/checkInService";
import { useDealsPlanGate } from "@/src/hooks/useDealsPlanGate";
import {
  fetchOwnerBusinessHours,
  type OwnerBusinessHours,
} from "@/src/services/ownerBookingService";
import { checkSlot, type SlotProblem } from "@/src/utils/dealSlotCheck";
import DealSlotBlockedModal from "@/src/components/DealSlotBlockedModal";
import { fetchMySlotOffers } from "@/src/services/slotOfferService";
import type { SlotOffer } from "@/src/types/slotOffer";
import { dealMinutes, isActiveDeal } from "@/src/utils/dealSlotCheck";
import { salonNow } from "@/src/utils/salonTimezone";
import { useRouter, useFocusEffect } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import {
  getDefaultAvatarImage,
} from "@/src/services/remoteConfigService";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { rtlMirror } from "@/src/constant/rtl";

dayjs.extend(weekOfYear);
dayjs.extend(isoWeek);

interface Appointment {
  id: number;
  appointmentDate: string;
  appointmentTime: string;
  appointmentType: "subscription" | "service";
  status: string;
  user: string;
  userEmail: string;
  userProfilePic?: string | null;
  userImage?: string | null;
  userAvatar?: string | null;
  subscription: string | null;
  subscriptionServices:
    | Array<{
        id: number;
        name: string;
        description: string;
        price: string;
        duration: {
          hours: number;
          minutes: number;
        };
      }>
    | {};
  subscriptionVisits: {
    used: number;
    total: number;
  } | null;
  services:
    | Array<{
        id: number;
        name: string;
        description: string;
        price: string;
        duration: {
          hours: number;
          minutes: number;
        };
      }>
    | {};
  totalPrice: number | {};
  paidAmount: string;
  staffId?: number | null;
  staffIsOwner?: boolean;
  staffName: string;
  staffEmail: string;
  notes: string | null;
  businessTitle: string;
  businessAddress: string;
  businessLogoUrl: string | null;
  createdAt: string;
}

interface CalendarAppointment {
  id: string;
  title: string;
  scheduled_at: string;
  date: string;
  start_minutes: number;
  duration_minutes: number;
  duration: string;
  price: number;
  status_label: string;
  client_name: string;
  avatar_url: string;
  originalAppointment: Appointment;
}

interface StaffLeave {
  id: number;
  staff_id: number;
  staff_name: string;
  type: "leave" | "break";
  start_date: string;
  start_time: string | null;
  end_date: string;
  end_time: string | null;
  reason: string | null;
  created_at: string;
  /** Owner time off that closes the whole business (older backends omit it). */
  closes_business?: boolean;
}

/** `GET /api/staff` row — only the fields the owner's staff filter needs. */
interface CalendarStaffMember {
  id: number;
  name: string;
  is_owner?: boolean;
  invitation_token?: string | null;
  invitation_status?: string;
  user?: { profile_image_url: string | null } | null;
}

interface AppointmentsListResponse {
  success: boolean;
  message: string;
  data: {
    data: Appointment[];
    meta: {
      current_page: number;
      per_page: number;
      total: number;
      last_page: number;
    };
  };
}

interface PositionedAppointment {
  appointment: CalendarAppointment;
  top: number;
  height: number;
  column: number;
  totalColumns: number;
}

interface BreakBlock {
  leave: StaffLeave;
  startMinutes: number;
  endMinutes: number;
}

type ViewMode = "day" | "week" | "month";

const SLOT_INTERVAL_MINUTES = 30;
const HOUR_HEIGHT = heightScale(60);
const DAY_HOUR_HEIGHT = heightScale(80);
const MIN_BLOCK_HEIGHT_COMPACT = heightScale(44);
const MIN_BLOCK_HEIGHT_DETAILED = heightScale(52);
const TIME_GUTTER_WIDTH = widthScale(58);
const WEEK_GUTTER_WIDTH = widthScale(48);
const BLOCK_LINE_HEIGHT = moderateHeightScale(16);
// Appointment box text: cap OS font scaling and shrink text to fit short
// boxes, so nothing is cut on small phones / big font settings (user 11-19).
const BLOCK_FONT_SCALE_CAP = 1.15;
const BLOCK_MIN_TEXT_SCALE = 0.75;
const BLOCK_WRAPPER_PAD_BOTTOM = moderateHeightScale(2);
const GRID_START_HOUR = 0;
const GRID_END_HOUR = 24;
const MONTH_CELL_HEIGHT = heightScale(60);
const DAY_CIRCLE_SIZE = widthScale(36);
const SWIPE_THRESHOLD = moderateWidthScale(50);
const APPLY_BOX_WIDTH = widthScale(168);
// Tallest apply box: break times plus the owner's "close the whole business" option.
const APPLY_BOX_MAX_HEIGHT = heightScale(200);
// Backend caps per_page at 100; a busy month is fetched page by page.
const APPOINTMENTS_PAGE_SIZE = 100;
const APPOINTMENTS_MAX_PAGES = 20;
// `without_pending` returns every visit of the day. Cancelled and expired ones
// free their slot, so they stay off the grid (no lane, no month dot).
const HIDDEN_CALENDAR_STATUSES = new Set([
  "cancelled",
  "canceled",
  "expired",
  "pending",
]);
const TIME_BLOCKING_STATUSES = new Set(["scheduled", "checked_in", "in_service"]);
const DEFAULT_OVERLAY_ANCHOR = {
  top: moderateHeightScale(42),
  left: moderateWidthScale(12),
};

const getWeekDays = (date: dayjs.Dayjs) => {
  const startOfWeek = date.startOf("isoWeek");
  return Array.from({ length: 7 }).map((_, i) => startOfWeek.add(i, "day"));
};

const formatHourLabel = (hour: number) =>
  dayjs().startOf("day").hour(hour % 24).format("h A");

// Set clock fields (not add a duration) so DST-change days don't shift by 1h
const minutesToClock = (minutes: number) =>
  dayjs()
    .startOf("day")
    .hour(Math.floor(minutes / 60) % 24)
    .minute(minutes % 60);

const formatMinutesLabel = (minutes: number) =>
  minutesToClock(minutes).format("h:mm A");

const toTitleCase = (text: string) =>
  text.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

const formatShortTimeLabel = (minutes: number) => {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${hour % 12 || 12}:${minute.toString().padStart(2, "0")}`;
};

const resolveCustomerAvatar = (appointment: Appointment) => {
  const fallback = getDefaultAvatarImage();
  const raw =
    appointment.userProfilePic ??
    appointment.userImage ??
    appointment.userAvatar ??
    null;

  if (typeof raw !== "string" || raw.trim() === "") return fallback;

  const trimmed = raw.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  const base = (process.env.EXPO_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
  const path = trimmed.replace(/^\//, "");
  return path ? `${base}/${path}` : fallback;
};

// Google Calendar–style layout: overlapping appointments sit side-by-side in lanes
const layoutDayAppointments = (
  dayAppointments: CalendarAppointment[],
  startHour: number,
  minBlockHeight: number,
  hourHeight: number = HOUR_HEIGHT,
): PositionedAppointment[] => {
  const blockMinutes = (appointment: CalendarAppointment) =>
    Math.max(appointment.duration_minutes, SLOT_INTERVAL_MINUTES);

  const getEnd = (appointment: CalendarAppointment) =>
    appointment.start_minutes + blockMinutes(appointment);

  const sorted = [...dayAppointments].sort(
    (a, b) =>
      a.start_minutes - b.start_minutes || getEnd(b) - getEnd(a),
  );

  if (sorted.length === 0) return [];

  // Build transitive overlap clusters
  const clusters: CalendarAppointment[][] = [];
  let cluster: CalendarAppointment[] = [];
  let clusterEnd = -1;

  sorted.forEach((appointment) => {
    if (cluster.length > 0 && appointment.start_minutes >= clusterEnd) {
      clusters.push(cluster);
      cluster = [];
      clusterEnd = -1;
    }
    cluster.push(appointment);
    clusterEnd = Math.max(clusterEnd, getEnd(appointment));
  });
  if (cluster.length > 0) clusters.push(cluster);

  const positioned: PositionedAppointment[] = [];
  const placed: { start: number; column: number; cluster: number }[] = [];

  clusters.forEach((group, clusterIndex) => {
    // columnEnds[i] = end minutes of the last appointment placed in that lane
    const columnEnds: number[] = [];
    const assignments: { appointment: CalendarAppointment; column: number }[] =
      [];

    group.forEach((appointment) => {
      let column = columnEnds.findIndex(
        (end) => appointment.start_minutes >= end,
      );
      if (column === -1) {
        column = columnEnds.length;
        columnEnds.push(getEnd(appointment));
      } else {
        columnEnds[column] = getEnd(appointment);
      }
      assignments.push({ appointment, column });
    });

    const totalColumns = columnEnds.length;

    assignments.forEach(({ appointment, column }) => {
      const offsetMinutes = appointment.start_minutes - startHour * 60;
      const duration = blockMinutes(appointment);
      positioned.push({
        appointment,
        top: (offsetMinutes / 60) * hourHeight,
        height: Math.max((duration / 60) * hourHeight, minBlockHeight),
        column,
        totalColumns,
      });
      placed.push({
        start: appointment.start_minutes,
        column,
        cluster: clusterIndex,
      });
    });
  });

  // The min height must not run under the next booking below (it covered
  // the earlier card's text): stop each box where the next one starts.
  positioned.forEach((item, i) => {
    const me = placed[i];
    let nextStart = Infinity;
    placed.forEach((other, j) => {
      if (j === i || other.start <= me.start) return;
      if (other.cluster === me.cluster && other.column !== me.column) return;
      nextStart = Math.min(nextStart, other.start);
    });
    if (nextStart !== Infinity) {
      const room = ((nextStart - me.start) / 60) * hourHeight;
      item.height = Math.max(
        Math.min(item.height, room),
        (blockMinutes(item.appointment) / 60) * hourHeight,
      );
    }
  });

  return positioned;
};

/**
 * How the text of one appointment box fits its height: how many lines to
 * show, the text scale, and the vertical padding. Lines are dropped from
 * the bottom (week: duration first) before text gets smaller than the min.
 */
const fitBlockText = (
  boxHeight: number,
  lineHeights: number[],
  padNormal: number,
  padTight: number,
  minLines: number,
  gapNormal = 0,
) => {
  const fs = Math.min(PixelRatio.getFontScale(), BLOCK_FONT_SCALE_CAP);
  const inner = boxHeight - BLOCK_WRAPPER_PAD_BOTTOM;
  for (let lines = lineHeights.length; lines >= minLines; lines--) {
    const textH =
      lineHeights.slice(0, lines).reduce((sum, h) => sum + h, 0) * fs;
    if (inner >= textH + padNormal * 2 + gapNormal * (lines - 1)) {
      return { lines, scale: 1, pad: padNormal };
    }
    const scale = (inner - padTight * 2) / textH;
    if (scale >= BLOCK_MIN_TEXT_SCALE || lines === minLines) {
      return {
        lines,
        scale: Math.max(Math.min(scale, 1), BLOCK_MIN_TEXT_SCALE),
        pad: padTight,
      };
    }
  }
  return { lines: minLines, scale: BLOCK_MIN_TEXT_SCALE, pad: padTight };
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      flex: 1,
    },
    toolbar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(12),
      paddingBottom: moderateHeightScale(8),
    },
    segmentGroup: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      borderRadius: moderateWidthScale(8),
      borderWidth: 1,
      borderColor: theme.borderLight,
      backgroundColor: theme.secondary,
      overflow: "hidden",
    },
    segment: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
    },
    segmentActive: {
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(8),
    },
    segmentText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    segmentTextActive: {
      color: theme.white,
      fontFamily: fonts.fontMedium,
    },
    toolbarRight: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      gap: moderateWidthScale(6),
    },
    todayButton: {
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(7),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.orangeBrown30,
    },
    todayButtonText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.selectCard,
    },
    arrowButton: {
      minWidth: widthScale(44),
      minHeight: widthScale(44),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(8),
    },
    rangeRow: {
      alignItems: "center",
      paddingBottom: moderateHeightScale(10),
    },
    rangeText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    daysStrip: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: moderateHeightScale(6),
      borderTopWidth: 1,
      borderTopColor: theme.borderLight,
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    daysStripGutter: {
      width: TIME_GUTTER_WIDTH,
    },
    dayCell: {
      alignItems: "center",
    },
    dayName: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(5),
    },
    dayNumberContainer: {
      width: DAY_CIRCLE_SIZE,
      height: DAY_CIRCLE_SIZE,
      borderRadius: DAY_CIRCLE_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    dayNumberSelected: {
      backgroundColor: theme.darkGreen,
    },
    dayNumberToday: {
      borderWidth: 1.5,
      borderColor: theme.orangeBrown,
    },
    dayNumber: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
      includeFontPadding: false,
    },
    dayNumberSelectedText: {
      color: theme.white,
      fontFamily: fonts.fontBold,
    },
    dayNumberTodayText: {
      color: theme.selectCard,
      fontFamily: fonts.fontBold,
    },
    dayDot: {
      width: widthScale(5),
      height: widthScale(5),
      borderRadius: widthScale(3),
      backgroundColor: theme.buttonBack,
      marginTop: moderateHeightScale(3),
    },
    dayDotPlaceholder: {
      width: widthScale(5),
      height: widthScale(5),
      marginTop: moderateHeightScale(3),
    },
    weekDayCellPill: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: moderateHeightScale(5),
      paddingHorizontal: moderateWidthScale(4),
      borderRadius: moderateWidthScale(8),
    },
    weekDayCellPillSelected: {
      backgroundColor: theme.darkGreen,
    },
    weekDayCellPillToday: {
      borderWidth: 1.5,
      borderColor: theme.orangeBrown,
    },
    agendaContainer: {
      flex: 1,
      position: "relative",
    },
    agendaHeader: {
      flexDirection: "row",
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
      backgroundColor: theme.lightGreen05,
    },
    todayLabel: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(14),
    },
    todayLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      flexShrink: 1,
    },
    staffFilterPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      flexShrink: 1,
      maxWidth: widthScale(150),
      minHeight: heightScale(36),
      paddingHorizontal: moderateWidthScale(10),
      borderRadius: moderateWidthScale(8),
      borderWidth: 1,
      borderColor: theme.borderLight,
      backgroundColor: theme.white,
    },
    staffFilterPillText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    manageAvailabilityButton: {
      flexShrink: 0,
      minHeight: heightScale(36),
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.darkGreen,
    },
    todayText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    leaveBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.background,
      borderWidth: 1,
      borderColor: theme.primary,
      marginLeft: moderateWidthScale(8),
    },
    leaveBoxText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.primary,
    },
    manageAvailabilityText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    gridRow: {
      flexDirection: "row",
    },
    timeGutter: {
      width: TIME_GUTTER_WIDTH,
      borderRightWidth: 1,
      borderRightColor: theme.borderLight,
    },
    hourLabel: {
      position: "absolute",
      // Full gutter width so "12 PM" stays on one line (big font settings)
      left: moderateWidthScale(2),
      right: moderateWidthScale(4),
      textAlign: "right",
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    columnsArea: {
      flex: 1,
    },
    hourLine: {
      position: "absolute",
      left: 0,
      right: 0,
      height: 1,
      backgroundColor: theme.borderLight,
    },
    halfHourLine: {
      position: "absolute",
      left: 0,
      right: 0,
      height: 1,
      backgroundColor: theme.lightGreen05,
    },
    columnsRow: {
      flexDirection: "row",
    },
    dayColumn: {
      position: "relative",
      borderLeftWidth: 1,
      borderLeftColor: theme.borderLight,
    },
    dayColumnSelected: {
      backgroundColor: theme.lightGreen05,
    },
    blockWrapper: {
      position: "absolute",
      zIndex: 2,
      paddingHorizontal: moderateWidthScale(1),
      paddingBottom: BLOCK_WRAPPER_PAD_BOTTOM,
    },
    block: {
      flex: 1,
      borderRadius: moderateWidthScale(8),
      borderLeftWidth: 3,
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(4),
      justifyContent: "center",
      overflow: "hidden",
      shadowColor: theme.shadow,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 2,
      elevation: 1,
    },
    // Opaque base so overlapping tinted blocks don't blend into grey.
    blockBase: {
      flex: 1,
      borderRadius: moderateWidthScale(8),
      backgroundColor: theme.background,
    },
    blockDetailed: {
      justifyContent: "flex-start",
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      gap: moderateHeightScale(2),
      borderLeftWidth: 4,
    },
    blockHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    blockClientDetailed: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textTransform: "capitalize",
    },
    blockTimeRange: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    blockServiceDetailed: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreenLight,
    },
    blockTime: {
      fontSize: fontSize.size9,
      fontFamily: fonts.fontBold,
      lineHeight: BLOCK_LINE_HEIGHT,
    },
    blockClient: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      lineHeight: BLOCK_LINE_HEIGHT,
      textTransform:"capitalize"
    },
    blockService: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreenLight,
      lineHeight: BLOCK_LINE_HEIGHT,
      textTransform:"capitalize"
    },
    // Live deal: just a tag at the slot's top-right, under the booking
    // cards (zIndex 1 < 2) so their lanes never move (user 11-06)
    dealBand: {
      position: "absolute",
      zIndex: 1,
      left: moderateWidthScale(1),
      right: moderateWidthScale(1),
      alignItems: "flex-end",
      overflow: "hidden",
    },
    dealBandPaused: { opacity: 0.55 },
    dealBandTag: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
      margin: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(2),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.orangeBrown30,
    },
    dealBandText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    slotDealRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(6),
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: theme.orangeBrown,
      backgroundColor: theme.orangeBrown015,
    },
    slotDealTitle: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    slotDealSub: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    breakBlock: {
      position: "absolute",
      zIndex: 2,
      left: moderateWidthScale(1),
      right: moderateWidthScale(1),
      borderRadius: moderateWidthScale(4),
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: theme.lightRedBorder,
      backgroundColor: theme.lightRed,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      paddingHorizontal: moderateWidthScale(1),
    },
    leaveLabelText: {
      fontSize: fontSize.size8,
      fontFamily: fonts.fontBold,
      color: theme.red,
      textAlign: "center",
      includeFontPadding: false,
      // fontScale floors at 12pt; shrink so label fits narrow week columns
      transform: [{ scale: 0.7 }],
    },
    closedTint: {
      position: "absolute",
      zIndex: 2,
      top: moderateHeightScale(1),
      left: moderateWidthScale(1),
      right: moderateWidthScale(1),
      bottom: moderateHeightScale(1),
      borderRadius: moderateWidthScale(4),
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: theme.lightRedBorder,
      backgroundColor: theme.lightRed,
      overflow: "hidden",
    },
    closedChip: {
      position: "absolute",
      zIndex: 3,
      top: moderateHeightScale(6),
      left: moderateWidthScale(1),
      right: moderateWidthScale(1),
      alignItems: "center",
    },
    nowLine: {
      position: "absolute",
      left: 0,
      right: 0,
      height: 1.5,
      backgroundColor: theme.buttonBack,
      zIndex: 5,
    },
    nowDot: {
      position: "absolute",
      left: -widthScale(3),
      top: -widthScale(3),
      width: widthScale(7),
      height: widthScale(7),
      borderRadius: widthScale(4),
      backgroundColor: theme.buttonBack,
    },
    nowPill: {
      position: "absolute",
      right: moderateWidthScale(2),
      paddingHorizontal: moderateWidthScale(5),
      paddingVertical: moderateHeightScale(2),
      borderRadius: moderateWidthScale(4),
      backgroundColor: theme.buttonBack,
      zIndex: 6,
    },
    nowPillText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    monthWeekdaysRow: {
      flexDirection: "row",
      paddingBottom: moderateHeightScale(6),
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    monthWeekdayText: {
      flex: 1,
      textAlign: "center",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontSemiBold,
      color: theme.lightGreen,
    },
    monthRow: {
      flexDirection: "row",
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    monthCell: {
      flex: 1,
      height: MONTH_CELL_HEIGHT,
      alignItems: "center",
      justifyContent: "flex-start",
      paddingTop: moderateHeightScale(6),
      borderRightWidth: 1,
      borderRightColor: theme.borderLight,
    },
    monthCellSelected: {
      backgroundColor: theme.lightGreen07,
    },
    monthCellNumber: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    monthCellNumberMuted: {
      color: theme.lightGreen4,
    },
    monthCellNumberToday: {
      color: theme.selectCard,
      fontFamily: fonts.fontBold,
    },
    monthDotsRow: {
      flexDirection: "row",
      gap: moderateWidthScale(2),
      marginTop: moderateHeightScale(4),
    },
    monthDot: {
      width: widthScale(5),
      height: widthScale(5),
      borderRadius: widthScale(3),
      backgroundColor: theme.buttonBack,
    },
    monthLeaveDot: {
      width: widthScale(5),
      height: widthScale(5),
      borderRadius: widthScale(3),
      backgroundColor: theme.red,
    },
    monthCountText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      marginTop: moderateHeightScale(2),
    },
    monthListHeader: {
      paddingHorizontal: moderateWidthScale(14),
      paddingTop: moderateHeightScale(14),
      paddingBottom: moderateHeightScale(6),
    },
    monthListHeaderText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    listCard: {
      marginHorizontal: moderateWidthScale(14),
      marginBottom: moderateHeightScale(10),
      borderRadius: moderateWidthScale(10),
      borderLeftWidth: 3,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
    },
    emptyState: {
      paddingVertical: moderateHeightScale(24),
      alignItems: "center",
    },
    emptyStateText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    applyBoxOverlay: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 10,
    },
    applyBoxDropdown: {
      position: "absolute",
      width: APPLY_BOX_WIDTH,
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(5),
      paddingHorizontal: moderateWidthScale(5),
      paddingVertical: moderateHeightScale(5),
      borderWidth: 1,
      borderColor: theme.borderLine,
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: 0.18,
      shadowRadius: 6,
      elevation: 6,
    },
    applyBoxHeaderRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(1),
    },
    applyBoxCloseBtn: {
      padding: moderateWidthScale(1),
      marginTop: moderateHeightScale(-2),
      marginRight: moderateWidthScale(-2),
    },
    slotMenu: {
      gap: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(8),
    },
    slotMenuRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(40),
      paddingHorizontal: moderateWidthScale(8),
      borderRadius: moderateWidthScale(6),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    slotMenuRowPrimary: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    slotMenuText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    slotMenuTextPrimary: { color: theme.white },
    slotPassedRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    slotPassedText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    applyBoxDateText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.text,
    },
    applyBoxHint: {
      fontSize: fontSize.size9,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(3),
      lineHeight: moderateHeightScale(12),
    },
    applyBoxRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      marginBottom: moderateHeightScale(3),
    },
    applyBoxRadioRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
    },
    applyBoxRadioOuter: {
      width: widthScale(12),
      height: widthScale(12),
      borderRadius: widthScale(6),
      borderWidth: 1.5,
      borderColor: theme.borderLine,
      alignItems: "center",
      justifyContent: "center",
    },
    applyBoxRadioOuterSelected: {
      borderColor: theme.primary,
    },
    applyBoxRadioInner: {
      width: widthScale(5),
      height: widthScale(5),
      borderRadius: widthScale(3),
      backgroundColor: theme.primary,
    },
    applyBoxOptionText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.text,
    },
    applyBoxClosureRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      minHeight: moderateHeightScale(28),
    },
    applyBoxCheckbox: {
      width: widthScale(12),
      height: widthScale(12),
      borderRadius: moderateWidthScale(2),
      borderWidth: 1.5,
      borderColor: theme.borderLine,
      alignItems: "center",
      justifyContent: "center",
    },
    applyBoxCheckboxChecked: {
      borderColor: theme.primary,
      backgroundColor: theme.primary,
    },
    applyBoxSlotRow: {
      flexDirection: "row",
      gap: moderateWidthScale(4),
      marginBottom: moderateHeightScale(3),
    },
    applyBoxSlotLabel: {
      fontSize: fontSize.size9,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(1),
    },
    applyBoxTimeTouch: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderWidth: 1,
      borderColor: theme.borderLine,
      borderRadius: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(5),
      paddingVertical: moderateHeightScale(3),
    },
    applyBoxTimeText: {
      fontSize: fontSize.size9,
      fontFamily: fonts.fontRegular,
      color: theme.text,
    },
    applyBoxButtonWrap: {
      flexDirection: "row",
      justifyContent: "flex-end",
    },
    applyBoxButton: {
      paddingVertical: moderateHeightScale(3),
      paddingHorizontal: moderateWidthScale(10),
      borderRadius: moderateWidthScale(4),
      backgroundColor: theme.primary,
      alignItems: "center",
    },
    applyBoxButtonText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    leaveDetailBoxOverlay: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 10,
    },
    leaveDetailBoxDropdown: {
      position: "absolute",
      width: APPLY_BOX_WIDTH,
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(5),
      paddingHorizontal: moderateWidthScale(5),
      paddingVertical: moderateHeightScale(5),
      borderWidth: 1,
      borderColor: theme.borderLine,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.18,
      shadowRadius: 6,
      elevation: 6,
    },
    leaveDetailBoxHeaderRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(2),
    },
    leaveDetailBoxDateText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.text,
    },
    leaveDetailBoxCloseBtn: {
      padding: moderateWidthScale(2),
      marginTop: moderateHeightScale(-2),
      marginRight: moderateWidthScale(-2),
    },
    leaveDetailBoxTimeText: {
      fontSize: fontSize.size9,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(2),
    },
    leaveDetailBoxRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: moderateHeightScale(2),
    },
    leaveDetailBoxLabel: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      width: moderateWidthScale(60),
    },
    leaveDetailBoxValue: {
      flex: 1,
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.text,
    },
    leaveDetailBoxTypeWrap: {
      marginBottom: moderateHeightScale(4),
    },
    leaveDetailBoxTypeBadge: {
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(2),
      borderRadius: moderateWidthScale(4),
      backgroundColor: theme.lightRed,
      alignSelf: "flex-start",
    },
    leaveDetailBoxTypeBadgeText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.red,
    },
    leaveDetailBoxCancelWrap: {
      flexDirection: "row",
      justifyContent: "flex-end",
    },
    leaveDetailBoxCancelBtn: {
      paddingVertical: moderateHeightScale(4),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(5),
      backgroundColor: theme.primary,
      alignItems: "center",
    },
    leaveDetailBoxCancelBtnText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    navRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(12),
      paddingBottom: moderateHeightScale(10),
    },
    navRangeText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    dayNavRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(8),
      paddingBottom: moderateHeightScale(8),
    },
    weekStaffGutter: {
      width: WEEK_GUTTER_WIDTH,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: moderateHeightScale(4),
      gap: moderateHeightScale(2),
    },
    weekStaffGutterText: {
      fontSize: fontSize.size9,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center" as const,
      includeFontPadding: false,
    },
    cancelledLabel: {
      color: theme.red,
      fontFamily: fonts.fontBold,
    },
    overlapBadge: {
      position: "absolute",
      top: moderateHeightScale(2),
      right: moderateWidthScale(2),
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(8),
      minWidth: widthScale(18),
      height: widthScale(18),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
    },
    overlapBadgeText: {
      fontSize: fontSize.size8,
      fontFamily: fonts.fontBold,
      color: theme.white,
      includeFontPadding: false,
    },
    overlapListDropdown: {
      position: "absolute",
      left: moderateWidthScale(16),
      right: moderateWidthScale(16),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(14),
      shadowColor: theme.shadow,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 12,
      elevation: 8,
      maxHeight: moderateHeightScale(340),
      zIndex: 999,
    },
    overlapListHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(10),
      paddingBottom: moderateHeightScale(8),
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    overlapListTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    overlapListScroll: {
      flexGrow: 0,
    },
    overlapListItem: {
      flexDirection: "row",
      alignItems: "center",
      borderLeftWidth: 3,
      borderRadius: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(10),
      marginBottom: moderateHeightScale(6),
    },
    overlapListName: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    overlapListService: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreenLight,
      marginTop: moderateHeightScale(2),
    },
    overlapListTime: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      marginRight: moderateWidthScale(4),
    },
    listCardRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    listCardTimeWrap: {
      width: moderateWidthScale(50),
      alignItems: "center",
      marginRight: moderateWidthScale(10),
    },
    listCardTime: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    listCardPeriod: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    listCardContent: {
      flex: 1,
    },
    listCardName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textTransform: "capitalize",
    },
    listCardService: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreenLight,
      marginTop: moderateHeightScale(2),
      textTransform: "capitalize",
    },
    fab: {
      position: "absolute",
      bottom: moderateHeightScale(20),
      right: moderateWidthScale(20),
      width: widthScale(52),
      height: widthScale(52),
      borderRadius: widthScale(26),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: theme.shadow,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.25,
      shadowRadius: 5,
      elevation: 6,
      zIndex: 10,
    },
    monthListHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(14),
      paddingTop: moderateHeightScale(14),
      paddingBottom: moderateHeightScale(6),
    },
    monthListCountText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    monthDateCircle: {
      width: DAY_CIRCLE_SIZE,
      height: DAY_CIRCLE_SIZE,
      borderRadius: DAY_CIRCLE_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    monthDateCircleSelected: {
      backgroundColor: theme.darkGreen,
    },
    monthDateCircleTodayRing: {
      borderWidth: 1.5,
      borderColor: theme.orangeBrown,
    },
  });

interface CalendarScreenProps {
  fullscreen?: boolean;
}

export default function CalendarScreen({ fullscreen = false }: CalendarScreenProps) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const scrollViewRef = useRef<ScrollView>(null);
  const overlayContainerRef = useRef<View>(null);
  // Manage Availability / leave badge in the Today bar (same spot).
  const availabilityButtonRef = useRef<View>(null);
  const { showBanner } = useNotificationContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userRole = useAppSelector((state: any) => state.user.userRole);
  const businessStatus = useAppSelector(
    (state: any) => state.user.businessStatus,
  );

  useEffect(() => {
    dayjs.locale(i18n.language || "en");
  }, [i18n.language]);

  // "Today" and the now line run on the salon's clock, like bookings and free
  // slots (client 11-06). Phone clock only until the salon's zone is known.
  const [salonTz, setSalonTz] = useState<string | null>(null);
  const today = salonNow(null, salonTz).today;
  const [viewMode, setViewMode] = useState<ViewMode>("day");
  const hourHeight = viewMode === "day" ? DAY_HOUR_HEIGHT : HOUR_HEIGHT;
  const [selectedDate, setSelectedDate] = useState(today);
  const [week, setWeek] = useState(getWeekDays(today));
  const [appointments, setAppointments] = useState<CalendarAppointment[]>([]);
  const [leaves, setLeaves] = useState<StaffLeave[]>([]);
  const [loading, setLoading] = useState(false);
  const [nowMinutes, setNowMinutes] = useState(
    () => salonNow(null, null).minutes,
  );
  const scrollToSlotRef = useRef<number | null>(null);
  const [overlapListVisible, setOverlapListVisible] = useState(false);
  const [overlapListItems, setOverlapListItems] = useState<CalendarAppointment[]>([]);
  const [overlapListAnchorTop, setOverlapListAnchorTop] = useState(0);
  const [applyBoxVisible, setApplyBoxVisible] = useState(false);
  const [applyBoxDate, setApplyBoxDate] = useState(today);
  const [applyBoxType, setApplyBoxType] = useState<"leave" | "break">("leave");
  const [applyBoxSlotHour, setApplyBoxSlotHour] = useState(9);
  const [applyBoxBreakStartMinutes, setApplyBoxBreakStartMinutes] = useState(0);
  const [applyBoxBreakEndHour, setApplyBoxBreakEndHour] = useState(10);
  const [applyBoxBreakEndMinutes, setApplyBoxBreakEndMinutes] = useState(0);
  const [applyBoxTimePickerVisible, setApplyBoxTimePickerVisible] =
    useState(false);
  const [applyBoxTimePickerTarget, setApplyBoxTimePickerTarget] = useState<
    "start" | "end" | null
  >(null);
  const [applyBoxLoading, setApplyBoxLoading] = useState(false);
  const [applyBoxClosesBusiness, setApplyBoxClosesBusiness] = useState(false);
  const [staffFilterId, setStaffFilterId] = useState<StaffIdFilter>("all");
  const [staffOptions, setStaffOptions] = useState<StaffPickerRow[]>([]);
  const [staffPickerVisible, setStaffPickerVisible] = useState(false);
  const appointmentsRequestRef = useRef(0);
  const [leaveDetailBoxVisible, setLeaveDetailBoxVisible] = useState(false);
  const [selectedLeave, setSelectedLeave] = useState<StaffLeave | null>(null);
  const [leaveDetailCancelling, setLeaveDetailCancelling] = useState(false);
  const [overlayAnchor, setOverlayAnchor] = useState(DEFAULT_OVERLAY_ANCHOR);
  // Owner tapped a free slot: choose New appointment or Break / time off.
  const [slotMenu, setSlotMenu] = useState<{
    day: dayjs.Dayjs;
    minutes: number;
  } | null>(null);
  // Set when the owner leaves to book; the calendar reloads on return.
  const refreshAppointmentsOnReturn = useRef(false);

  const canManageLeaves = userRole === "staff" || userRole === "business";
  const isOwner = userRole === "business";
  const { ensureCanPostDeals, planModal: dealsPlanModal } = useDealsPlanGate();
  const ownerBusinessId = useAppSelector(
    (state: any) => getOwnBusinessIds(state.user)[0] ?? 0,
  );
  // Salon hours for the Post a Deal check: fetched when the slot menu opens,
  // reused for 5 min.
  const dealHoursRef = useRef<{
    at: number;
    promise: Promise<OwnerBusinessHours | null>;
  } | null>(null);
  // Post a Deal refused on the calendar: popup with the reason + day's hours
  const [dealBlock, setDealBlock] = useState<{
    date: string;
    time: string;
    problem: SlotProblem;
    /** Post a Deal params for "Pick another time" */
    params: Record<string, string>;
  } | null>(null);
  const loadDealHours = useCallback(() => {
    if (!ownerBusinessId) return Promise.resolve(null);
    const cached = dealHoursRef.current;
    if (cached && Date.now() - cached.at < 5 * 60_000) return cached.promise;
    const promise = fetchOwnerBusinessHours(ownerBusinessId).catch(() => null);
    dealHoursRef.current = { at: Date.now(), promise };
    return promise;
  }, [ownerBusinessId]);
  useEffect(() => {
    let active = true;
    loadDealHours().then((hours) => {
      if (active && hours?.timezone) setSalonTz(hours.timezone);
    });
    return () => {
      active = false;
    };
  }, [loadDealHours]);
  // Solo owners are the only provider: their time off always closes the
  // business and there is no team to filter by.
  const hasTeamFeatures = isOwner && !isSoloSubscription(businessStatus);
  const canCloseBusiness = hasTeamFeatures;
  const showStaffFilter = hasTeamFeatures && staffOptions.length > 0;
  const currentDate = selectedDate.format("YYYY-MM-DD");
  const isPastDate = selectedDate.isBefore(today, "day");

  const blockPalette = useMemo(
    () => [
      // Solid pastels (client sample): the shared rgba fills look grey here.
      { bg: "#DFE8D3", accent: theme.apptMintAccent },
      { bg: "#FBE6C9", accent: theme.apptPeachAccent },
      { bg: "#DDE5F6", accent: theme.apptBlueAccent },
      { bg: "#FBDDD5", accent: theme.apptPinkAccent },
      { bg: "#E8E0F4", accent: theme.apptLavenderAccent },
      { bg: "#FCEBC0", accent: theme.apptGoldAccent },
    ],
    [theme],
  );

  const getPalette = useCallback(
    (id: string) => {
      const numeric = Number(id.replace(/\D/g, "")) || id.length;
      return blockPalette[numeric % blockPalette.length];
    },
    [blockPalette],
  );

  const cancelledPalette = useMemo(
    () => ({ bg: theme.lightRed, accent: theme.red }),
    [theme],
  );

  const isCancelled = useCallback(
    (appt: CalendarAppointment) =>
      appt.originalAppointment.status === "cancelled",
    [],
  );

  const getApptPalette = useCallback(
    (appt: CalendarAppointment) =>
      isCancelled(appt) ? cancelledPalette : getPalette(appt.id),
    [isCancelled, cancelledPalette, getPalette],
  );

  const fetchRange = useMemo(() => {
    if (viewMode === "month") {
      return {
        from: selectedDate.startOf("month").startOf("isoWeek"),
        to: selectedDate.endOf("month").endOf("isoWeek"),
      };
    }
    return { from: week[0], to: week[6] };
  }, [viewMode, selectedDate, week]);

  // Leaves use calendar-month bounds in month view (not pad weeks).
  const leavesFetchRange = useMemo(() => {
    if (viewMode === "day") {
      const day = selectedDate;
      return { from: day, to: day };
    }
    if (viewMode === "month") {
      return {
        from: selectedDate.startOf("month"),
        to: selectedDate.endOf("month"),
      };
    }
    return { from: week[0], to: week[6] };
  }, [viewMode, selectedDate, week]);

  const fetchFrom = fetchRange.from.format("YYYY-MM-DD");
  const fetchTo = fetchRange.to.format("YYYY-MM-DD");
  const leavesFetchFrom = leavesFetchRange.from.format("YYYY-MM-DD");
  const leavesFetchTo = leavesFetchRange.to.format("YYYY-MM-DD");

  useEffect(() => {
    const tick = () => setNowMinutes(salonNow(null, salonTz).minutes);
    tick();
    const interval = setInterval(tick, 60000);
    return () => clearInterval(interval);
  }, [salonTz]);

  const fetchStaffOptions = useCallback(async () => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: CalendarStaffMember[];
      }>(staffEndpoints.list());
      if (!response.success || !Array.isArray(response.data)) return;
      setStaffOptions(
        response.data
          // Pending invites have no appointments yet.
          .filter(
            (member) =>
              !(
                member.invitation_token &&
                member.invitation_status !== "accepted"
              ),
          )
          .map((member) => ({
            staffId: member.id,
            name: member.name,
            profileImage: member.user?.profile_image_url ?? null,
            isOwner: member.is_owner === true,
            removed: false,
            isUnassigned: false,
          })),
      );
    } catch {
      // Filter stays hidden; the calendar still shows the whole team.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (hasTeamFeatures) {
        fetchStaffOptions();
      }
    }, [hasTeamFeatures, fetchStaffOptions]),
  );

  // Drop a filter whose staff member is gone (or when the filter no longer applies).
  useEffect(() => {
    if (staffFilterId === "all") return;
    if (
      !hasTeamFeatures ||
      !staffOptions.some((option) => option.staffId === staffFilterId)
    ) {
      setStaffFilterId("all");
    }
  }, [hasTeamFeatures, staffOptions, staffFilterId]);

  const selectedStaffOption = useMemo(
    () =>
      staffFilterId === "all"
        ? null
        : (staffOptions.find((option) => option.staffId === staffFilterId) ??
          null),
    [staffFilterId, staffOptions],
  );

  const fetchLeaves = useCallback(async () => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: StaffLeave[];
      }>(
        staffEndpoints.leavesList({
          start_date: leavesFetchFrom,
          end_date: leavesFetchTo,
        }),
      );

      if (response.success && response.data && Array.isArray(response.data)) {
        setLeaves(sortClosuresFirst(response.data));
      } else {
        setLeaves([]);
      }
    } catch {
      setLeaves([]);
    }
  }, [leavesFetchFrom, leavesFetchTo]);

  // Refetch leaves when range changes or screen focuses
  useEffect(() => {
    if (canManageLeaves) {
      fetchLeaves();
    }
  }, [canManageLeaves, fetchLeaves]);

  useFocusEffect(
    useCallback(() => {
      if (canManageLeaves) {
        fetchLeaves();
      }
    }, [canManageLeaves, fetchLeaves]),
  );

  // Owner's live / paused deals: a band on the grid (under bookings) and a
  // "Deal live here" row in the slot menu instead of Post a Deal (11-06).
  const [liveDeals, setLiveDeals] = useState<SlotOffer[]>([]);
  const loadLiveDeals = useCallback(async () => {
    if (!isOwner) return;
    try {
      // Server caps per_page at 50
      const res = await fetchMySlotOffers({ per_page: 50 });
      setLiveDeals(res.data.filter(isActiveDeal));
    } catch {
      // Not critical: Post a Deal still checks on its own.
    }
  }, [isOwner]);
  useFocusEffect(
    useCallback(() => {
      loadLiveDeals();
    }, [loadLiveDeals]),
  );
  /** date -> deals for the barber on screen (all barbers on "All staff") */
  const dealsByDate = useMemo(() => {
    const map: Record<string, SlotOffer[]> = {};
    liveDeals.forEach((deal) => {
      if (staffFilterId !== "all" && deal.staff && deal.staff.id !== staffFilterId) return;
      if (!map[deal.date]) map[deal.date] = [];
      map[deal.date].push(deal);
    });
    return map;
  }, [liveDeals, staffFilterId]);
  const dealAtSlot = useMemo(() => {
    if (!slotMenu) return null;
    return (
      (dealsByDate[slotMenu.day.format("YYYY-MM-DD")] ?? []).find((deal) => {
        const { start, end } = dealMinutes(deal);
        return slotMenu.minutes >= start && slotMenu.minutes < end;
      }) ?? null
    );
  }, [slotMenu, dealsByDate]);
  // "All staff" with a team: another barber may still post at this time.
  const canPostBesideDeal =
    staffFilterId === "all" && hasTeamFeatures && staffOptions.length > 1;

  // Refetch appointments every time the calendar regains focus (tab switch,
  // back from detail / another screen) so newly booked visits show up.
  useFocusEffect(
    useCallback(() => {
      if (userRole === "business" || userRole === "staff") {
        fetchAppointments(
          fetchFrom,
          fetchTo,
          userRole === "business" ? staffFilterId : "all",
        );
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fetchFrom, fetchTo, userRole, staffFilterId]),
  );

  const leaveForSelectedDate = useMemo(() => {
    const dateStr = selectedDate.format("YYYY-MM-DD");
    return leaves.find((l) => leaveCoversDay(l, dateStr));
  }, [leaves, selectedDate]);

  const getBreakBlocksForDay = useCallback(
    (day: dayjs.Dayjs): BreakBlock[] => {
      const dateStr = day.format("YYYY-MM-DD");
      return leaves
        .filter((l) => l.type === "break" && leaveCoversDay(l, dateStr))
        .map((l) => {
          const startMinutes =
            dateStr === l.start_date ? timeToMinutes(l.start_time, 0) : 0;
          const endMinutes =
            dateStr === l.end_date
              ? timeToMinutes(l.end_time, 24 * 60)
              : 24 * 60;
          return {
            leave: l,
            startMinutes,
            endMinutes,
          };
        })
        .filter((block) => block.endMinutes > block.startMinutes);
    },
    [leaves],
  );

  const getLeaveForDay = useCallback(
    (day: dayjs.Dayjs) => {
      const dateStr = day.format("YYYY-MM-DD");
      return leaves.find(
        (l) => l.type === "leave" && leaveCoversDay(l, dateStr),
      );
    },
    [leaves],
  );

  /** Dates in the current leaves response that have a close (leave) or break. */
  const leaveDotDates = useMemo(() => {
    const dates = new Set<string>();
    leaves.forEach((leave) => {
      let cursor = dayjs(leave.start_date);
      const end = dayjs(leave.end_date);
      if (!cursor.isValid() || !end.isValid()) return;
      while (cursor.isBefore(end, "day") || cursor.isSame(end, "day")) {
        dates.add(cursor.format("YYYY-MM-DD"));
        cursor = cursor.add(1, "day");
      }
    });
    return dates;
  }, [leaves]);

  const fetchAppointments = async (
    fromDate: string,
    toDate: string,
    staffId: StaffIdFilter,
  ) => {
    // Range or filter can change mid-fetch; only the latest request may write.
    const requestId = ++appointmentsRequestRef.current;
    setLoading(true);
    try {
      const collected: Appointment[] = [];
      let page = 1;
      let lastPage = 1;
      do {
        const response = await ApiService.get<AppointmentsListResponse>(
          appointmentsEndpoints.list({
            appointment_from_date: fromDate,
            appointment_to_date: toDate,
            status: "without_pending",
            sort: "appointment_date",
            direction: "asc",
            per_page: APPOINTMENTS_PAGE_SIZE,
            page,
            ...(staffId !== "all" && { staff_id: staffId }),
          }),
        );
        if (requestId !== appointmentsRequestRef.current) return;
        if (!response.success || !response.data) return;
        collected.push(...(response.data.data ?? []));
        lastPage = response.data.meta?.last_page ?? 1;
        page += 1;
      } while (page <= lastPage && page <= APPOINTMENTS_MAX_PAGES);

      setAppointments(
        transformAppointments(
          collected.filter(
            (appointment) => !HIDDEN_CALENDAR_STATUSES.has(appointment.status),
          ),
        ),
      );
    } catch (error: any) {
      if (requestId !== appointmentsRequestRef.current) return;
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToFetchAppointments"),
        "error",
        2500,
      );
    } finally {
      if (requestId === appointmentsRequestRef.current) {
        setLoading(false);
      }
    }
  };

  const transformAppointments = (
    apiAppointments: Appointment[],
  ): CalendarAppointment[] => {
    return apiAppointments.map((appointment) => {
      // Get service titles (subscription base or service base)
      const getServiceTitles = () => {
        if (
          appointment.appointmentType === "subscription" &&
          Array.isArray(appointment.subscriptionServices) &&
          appointment.subscriptionServices.length > 0
        ) {
          return appointment.subscriptionServices.map((s) => s.name).join(", ");
        } else if (
          appointment.appointmentType === "service" &&
          Array.isArray(appointment.services) &&
          appointment.services.length > 0
        ) {
          return appointment.services.map((s) => s.name).join(", ");
        }
        return t("service");
      };

      // Calculate total duration
      const calculateTotalDuration = (
        services: Array<{ duration: { hours: number; minutes: number } }> | {},
      ) => {
        if (!services || !Array.isArray(services) || services.length === 0)
          return 0;
        const totalMinutes = services.reduce((total, service) => {
          return total + service.duration.hours * 60 + service.duration.minutes;
        }, 0);
        return totalMinutes;
      };

      const services =
        appointment.appointmentType === "subscription"
          ? appointment.subscriptionServices
          : appointment.services;

      const totalMinutes = calculateTotalDuration(
        Array.isArray(services) ? services : [],
      );
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;

      let durationText = "";
      if (hours > 0 && minutes > 0) {
        durationText = `${t("calDurationHours", { count: hours })} ${t("mcDurationMinutes", { count: minutes })}`;
      } else if (hours > 0) {
        durationText = t("calDurationHours", { count: hours });
      } else {
        durationText = t("mcDurationMinutes", { count: minutes });
      }

      // Parse date and time
      // Date format is "MM/DD/YYYY"
      const dateParts = appointment.appointmentDate.split("/");
      const month = dateParts[0].padStart(2, "0");
      const day = dateParts[1].padStart(2, "0");
      const year = dateParts[2];
      const [hour, minute] = appointment.appointmentTime.split(":");

      const dateKey = `${year}-${month}-${day}`;
      const startMinutes =
        parseInt(hour, 10) * 60 + parseInt(minute || "0", 10);

      const scheduledAt = dayjs(
        `${dateKey} ${hour}:${minute}`,
        "YYYY-MM-DD HH:mm",
      ).toISOString();

      // Format status - show "Upcoming" for scheduled
      const statusLabel =
        appointment.status === "scheduled"
          ? t("upcomingApt")
          : appointment.status === "awaiting_outcome"
            ? t("statusAwaitingOutcome")
            : appointment.status === "no_show"
              ? t("statusNoShow")
              : appointment.status === "checked_in"
                ? t("ciCheckedIn")
                : appointment.status === "in_service"
                  ? t("ciInService")
                  : appointment.status;

      // Format client name (truncate if needed)
      const clientName =
        appointment.user.length > 12
          ? `${appointment.user.substring(0, 10)}...`
          : appointment.user;

      return {
        id: appointment.id.toString(),
        title: getServiceTitles(),
        scheduled_at: scheduledAt,
        date: dateKey,
        start_minutes: startMinutes,
        duration_minutes: totalMinutes,
        duration: durationText,
        price: parseFloat(appointment.paidAmount),
        status_label: statusLabel,
        client_name: clientName,
        avatar_url: resolveCustomerAvatar(appointment),
        originalAppointment: appointment,
      };
    });
  };

  const appointmentsByDate = useMemo(() => {
    const map: Record<string, CalendarAppointment[]> = {};
    appointments.forEach((appointment) => {
      if (!map[appointment.date]) map[appointment.date] = [];
      map[appointment.date].push(appointment);
    });

    return map;
  }, [appointments]);

  // Break / closed-day checks count visits still to come or under way:
  // scheduled, checked in and in service (check-in guide §14).
  const bookedByDate = useMemo(() => {
    const map: Record<string, CalendarAppointment[]> = {};
    appointments.forEach((appointment) => {
      if (!TIME_BLOCKING_STATUSES.has(appointment.originalAppointment.status)) return;
      if (!map[appointment.date]) map[appointment.date] = [];
      map[appointment.date].push(appointment);
    });
    return map;
  }, [appointments]);

  const gridDays = useMemo(
    () => (viewMode === "week" ? week : [selectedDate]),
    [viewMode, week, selectedDate],
  );

  // Full day grid, one row per hour (12 AM – 12 AM)
  const hours = useMemo(
    () =>
      Array.from(
        { length: GRID_END_HOUR - GRID_START_HOUR + 1 },
        (_, index) => GRID_START_HOUR + index,
      ),
    [],
  );

  const gridHeight = (GRID_END_HOUR - GRID_START_HOUR) * hourHeight;

  const layoutByDate = useMemo(() => {
    const map: Record<string, PositionedAppointment[]> = {};
    gridDays.forEach((day) => {
      const key = day.format("YYYY-MM-DD");
      map[key] = layoutDayAppointments(
        appointmentsByDate[key] ?? [],
        GRID_START_HOUR,
        viewMode === "day"
          ? MIN_BLOCK_HEIGHT_DETAILED
          : MIN_BLOCK_HEIGHT_COMPACT,
        hourHeight,
      );
    });
    return map;
  }, [gridDays, appointmentsByDate, viewMode, hourHeight]);

  const isTodayVisible = useMemo(
    () => gridDays.some((day) => day.isSame(today, "day")),
    [gridDays],
  );

  const nowTop = ((nowMinutes - GRID_START_HOUR * 60) / 60) * hourHeight;
  const showNowLine = isTodayVisible && viewMode !== "month";

  const monthWeeks = useMemo(() => {
    const start = selectedDate.startOf("month").startOf("isoWeek");
    const end = selectedDate.endOf("month").endOf("isoWeek");
    const rows: dayjs.Dayjs[][] = [];
    let cursor = start;
    while (cursor.isBefore(end, "day") || cursor.isSame(end, "day")) {
      rows.push(Array.from({ length: 7 }, (_, i) => cursor.add(i, "day")));
      cursor = cursor.add(7, "day");
    }
    return rows;
  }, [selectedDate]);

  const selectedDayAppointments = useMemo(
    () =>
      [...(appointmentsByDate[currentDate] ?? [])].sort(
        (a, b) => a.start_minutes - b.start_minutes,
      ),
    [appointmentsByDate, currentDate],
  );

  const applyBoxDayAppointments = useMemo(
    () =>
      getAppointmentsForDay(
        bookedByDate,
        applyBoxDate.format("YYYY-MM-DD"),
      ),
    [bookedByDate, applyBoxDate],
  );

  const applyBreakStartMinutes =
    applyBoxSlotHour * 60 + applyBoxBreakStartMinutes;
  const applyBreakEndMinutes =
    applyBoxBreakEndHour * 60 + applyBoxBreakEndMinutes;

  /** Earliest break start on a day: today = next slot on the salon clock. */
  const firstOpenMinute = (date: dayjs.Dayjs) =>
    date.isSame(today, "day")
      ? (Math.floor(nowMinutes / SLOT_INTERVAL_MINUTES) + 1) * SLOT_INTERVAL_MINUTES
      : 0;
  const applyBoxMinStart = firstOpenMinute(applyBoxDate);
  /** Late today, or the rest of the day is booked: no break can fit */
  const applyBoxBreakHasRoom =
    findNextAvailableBreakStart(
      applyBoxMinStart,
      applyBoxDayAppointments,
      applyBoxMinStart,
    ) !== null;

  const isApplyBoxTimeOptionAvailable = useCallback(
    (hours: number, minutes: number) => {
      if (applyBoxType !== "break") return true;

      const slotMinutes = hours * 60 + minutes;

      if (applyBoxTimePickerTarget === "start") {
        return (
          slotMinutes >= applyBoxMinStart &&
          isValidBreakStartSlot(slotMinutes, applyBoxDayAppointments)
        );
      }

      if (applyBoxTimePickerTarget === "end") {
        return (
          isValidBreakEndSlot(
            applyBreakStartMinutes,
            slotMinutes,
            applyBoxDayAppointments,
          ) &&
          !isTimeSlotInsideBookedPeriod(slotMinutes, applyBoxDayAppointments)
        );
      }

      return true;
    },
    [
      applyBoxType,
      applyBoxTimePickerTarget,
      applyBoxDayAppointments,
      applyBreakStartMinutes,
      applyBoxMinStart,
    ],
  );

  // Bring the grid to the target slot (from week badge tap), current time, or first appointment
  useEffect(() => {
    if (viewMode === "month") return;
    let anchorMinutes: number;
    if (scrollToSlotRef.current !== null) {
      anchorMinutes = scrollToSlotRef.current;
      scrollToSlotRef.current = null;
    } else if (isTodayVisible) {
      // Not nowMinutes: it updates a render after the salon's zone arrives
      anchorMinutes = salonNow(null, salonTz).minutes;
    } else {
      const firstAppointment = selectedDayAppointments[0];
      anchorMinutes = firstAppointment?.start_minutes ?? 9 * 60;
    }
    const offset =
      ((anchorMinutes - GRID_START_HOUR * 60) / 60) * hourHeight - HOUR_HEIGHT;
    const timeout = setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, offset),
        animated: false,
      });
    }, 80);
    return () => clearTimeout(timeout);
  }, [viewMode, currentDate, selectedDayAppointments.length, salonTz]);

  const closeOverlays = () => {
    setSlotMenu(null);
    setApplyBoxVisible(false);
    setLeaveDetailBoxVisible(false);
    setOverlapListVisible(false);
  };

  const setAnchorFromEvent = useCallback((event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    overlayContainerRef.current?.measureInWindow(
      (containerX, containerY, containerW, containerH) => {
        const rawTop = pageY - containerY;
        const rawLeft = pageX - containerX;
        setOverlayAnchor({
          top: Math.min(
            Math.max(moderateHeightScale(4), rawTop),
            Math.max(moderateHeightScale(4), containerH - APPLY_BOX_MAX_HEIGHT),
          ),
          left: Math.min(
            Math.max(moderateWidthScale(4), rawLeft),
            Math.max(moderateWidthScale(4), containerW - APPLY_BOX_WIDTH),
          ),
        });
      },
    );
  }, []);

  // Drop the box just under the Today-bar button, right-aligned with it.
  const anchorUnderAvailabilityButton = useCallback(() => {
    const button = availabilityButtonRef.current;
    const container = overlayContainerRef.current;
    if (!button || !container) return;
    container.measureInWindow((containerX, containerY, containerW) => {
      button.measureInWindow((x, y, w, h) => {
        setOverlayAnchor({
          top: y - containerY + h + moderateHeightScale(6),
          left: Math.min(
            Math.max(moderateWidthScale(4), x - containerX + w - APPLY_BOX_WIDTH),
            Math.max(moderateWidthScale(4), containerW - APPLY_BOX_WIDTH),
          ),
        });
      });
    });
  }, []);

  const goToDate = (date: dayjs.Dayjs) => {
    setSelectedDate(date);
    setWeek(getWeekDays(date));
  };

  // walk_in_waiting push: show today's day view, where the Checked-in list
  // lives; the list opens itself on Specific Pro.
  useEffect(() => {
    if (fullscreen || !canManageLeaves) return;
    const show = () => {
      if (!hasOpenCheckedInRequest()) return;
      setViewMode("day");
      goToDate(salonNow(null, salonTz).today);
    };
    show();
    return subscribeOpenCheckedInRequest(show);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, canManageLeaves, salonTz]);

  // Zone just arrived: if the salon's date differs from the phone's, the
  // calendar opened on the wrong "today".
  useEffect(() => {
    if (!salonTz) return;
    const phoneToday = dayjs();
    if (selectedDate.isSame(phoneToday, "day") && !today.isSame(phoneToday, "day")) {
      goToDate(today);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salonTz]);

  const handlePrev = useCallback(() => {
    closeOverlays();
    if (viewMode === "day") {
      goToDate(selectedDate.subtract(1, "day"));
    } else if (viewMode === "week") {
      goToDate(selectedDate.subtract(7, "day"));
    } else {
      goToDate(selectedDate.subtract(1, "month").startOf("month"));
    }
  }, [viewMode, selectedDate]);

  const handleNext = useCallback(() => {
    closeOverlays();
    if (viewMode === "day") {
      goToDate(selectedDate.add(1, "day"));
    } else if (viewMode === "week") {
      goToDate(selectedDate.add(7, "day"));
    } else {
      goToDate(selectedDate.add(1, "month").startOf("month"));
    }
  }, [viewMode, selectedDate]);

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-24, 24])
        .failOffsetY([-12, 12])
        .onEnd((event) => {
          "worklet";
          if (event.translationX <= -SWIPE_THRESHOLD) {
            runOnJS(handleNext)();
          } else if (event.translationX >= SWIPE_THRESHOLD) {
            runOnJS(handlePrev)();
          }
        }),
    [handleNext, handlePrev],
  );

  const handleToday = () => {
    closeOverlays();
    goToDate(today);
  };

  const rangeLabel = useMemo(() => {
    if (viewMode === "day") return selectedDate.format("ddd, MMM D, YYYY");
    if (viewMode === "month") return selectedDate.format("MMMM YYYY");
    return `${week[0].format("MMM D")} - ${week[6].format("MMM D, YYYY")}`;
  }, [viewMode, selectedDate, week]);

  const formatDate = (date: dayjs.Dayjs) => {
    if (date.isSame(today, "day")) {
      return t("today");
    } else if (date.isSame(today.add(1, "day"), "day")) {
      return t("tomorrow");
    } else if (date.isSame(today.subtract(1, "day"), "day")) {
      return t("yesterday");
    }
    return date.format("MMM D, YYYY");
  };

  const openLeaveDetailBox = (
    leave: StaffLeave,
    event?: GestureResponderEvent,
  ) => {
    setApplyBoxVisible(false);
    if (event) {
      setAnchorFromEvent(event);
    } else {
      setOverlayAnchor(DEFAULT_OVERLAY_ANCHOR);
    }
    setSelectedLeave(leave);
    setLeaveDetailBoxVisible(true);
  };

  const formatLeaveDetailDateOnly = (dateStr: string) =>
    formatLeaveDateDisplay(dateStr, true);

  const formatLeaveDetailTimeOnly = (timeStr: string | null) =>
    formatLeaveTimeDisplay(timeStr);

  const handleCancelLeaveFromBox = async () => {
    if (selectedLeave == null) return;
    setLeaveDetailCancelling(true);
    try {
      await ApiService.delete<{ success: boolean; message: string }>(
        staffEndpoints.leaveCancel(selectedLeave.id),
      );
      showBanner(
        t("success") || "Success",
        t("leaveCancelledSuccessfully"),
        "success",
        2500,
      );
      setLeaveDetailBoxVisible(false);
      setSelectedLeave(null);
      fetchLeaves();
    } catch (error: any) {
      showBanner(
        t("apiFailed") || "Error",
        error?.message ?? t("leaveDetailCancelFailed"),
        "error",
        2500,
      );
    } finally {
      setLeaveDetailCancelling(false);
    }
  };

  const setApplyBoxBreakTimes = useCallback(
    (startMinutes: number, endMinutes: number) => {
      const start = setMinutesOnDay(startMinutes);
      const end = setMinutesOnDay(endMinutes);
      setApplyBoxSlotHour(start.hours);
      setApplyBoxBreakStartMinutes(start.minutes);
      setApplyBoxBreakEndHour(end.hours);
      setApplyBoxBreakEndMinutes(end.minutes);
    },
    [],
  );

  const openApplyBox = (
    type: "leave" | "break" = "leave",
    startMinutes?: number,
    date?: dayjs.Dayjs,
    event?: GestureResponderEvent,
    /** Opened from the slot menu: stay where the owner tapped. */
    keepAnchor = false,
  ) => {
    setLeaveDetailBoxVisible(false);
    setSlotMenu(null);
    if (event) {
      setAnchorFromEvent(event);
    } else if (!keepAnchor) {
      setOverlayAnchor(DEFAULT_OVERLAY_ANCHOR);
    }
    const targetDate = date ?? selectedDate;
    setApplyBoxDate(targetDate);
    if (!targetDate.isSame(selectedDate, "day")) {
      setSelectedDate(targetDate);
    }
    setApplyBoxClosesBusiness(false);

    const dayAppointments = getAppointmentsForDay(
      bookedByDate,
      targetDate.format("YYYY-MM-DD"),
    );
    const minStart = firstOpenMinute(targetDate);
    const preferredStart = Math.max(startMinutes ?? 9 * 60, minStart);
    const openBreakStart =
      type === "break"
        ? findNextAvailableBreakStart(preferredStart, dayAppointments, minStart)
        : null;
    // No break can fit today: open on Day off, the Break option says why.
    const boxType = openBreakStart === null ? "leave" : "break";
    setApplyBoxType(boxType);
    const resolvedStart =
      openBreakStart ?? Math.min(preferredStart, 24 * 60 - SLOT_INTERVAL_MINUTES);
    const resolvedEnd =
      boxType === "break"
        ? findDefaultBreakEnd(resolvedStart, dayAppointments)
        : Math.min(resolvedStart + SLOT_INTERVAL_MINUTES, 24 * 60);

    setApplyBoxBreakTimes(resolvedStart, resolvedEnd);
    setApplyBoxVisible(true);
  };

  const selectApplyBoxType = (type: "leave" | "break") => {
    if (type !== "break") {
      setApplyBoxType(type);
      return;
    }
    const resolvedStart = findNextAvailableBreakStart(
      applyBreakStartMinutes,
      applyBoxDayAppointments,
      applyBoxMinStart,
    );
    if (resolvedStart === null) return;
    setApplyBoxType(type);
    const resolvedEnd = findDefaultBreakEnd(
      resolvedStart,
      applyBoxDayAppointments,
    );
    setApplyBoxBreakTimes(resolvedStart, resolvedEnd);
  };

  const formatApplyBoxTime = (hours: number, minutes: number) =>
    dayjs().startOf("day").hour(hours).minute(minutes).format("h:mm a");

  const handleApplyBoxTimeSelect = (hours: number, minutes: number) => {
    if (applyBoxTimePickerTarget === "start") {
      const newStartMinutes = hours * 60 + minutes;
      setApplyBoxSlotHour(hours);
      setApplyBoxBreakStartMinutes(minutes);

      const currentEndMinutes =
        applyBoxBreakEndHour * 60 + applyBoxBreakEndMinutes;
      if (
        currentEndMinutes <= newStartMinutes ||
        !isValidBreakEndSlot(
          newStartMinutes,
          currentEndMinutes,
          applyBoxDayAppointments,
        )
      ) {
        const nextEnd = findDefaultBreakEnd(
          newStartMinutes,
          applyBoxDayAppointments,
        );
        const end = setMinutesOnDay(nextEnd);
        setApplyBoxBreakEndHour(end.hours);
        setApplyBoxBreakEndMinutes(end.minutes);
      }
    } else if (applyBoxTimePickerTarget === "end") {
      setApplyBoxBreakEndHour(hours);
      setApplyBoxBreakEndMinutes(minutes);
    }
    setApplyBoxTimePickerVisible(false);
    setApplyBoxTimePickerTarget(null);
  };

  /**
   * Upcoming visits on a day for the time-off checks. With a staff filter on,
   * the loaded list is one person's, so fetch the whole team's day instead.
   */
  const getBookedAppointmentsForDay = async (
    dateStr: string,
  ): Promise<CalendarAppointment[]> => {
    if (staffFilterId === "all") {
      return getAppointmentsForDay(bookedByDate, dateStr);
    }
    const response = await ApiService.get<AppointmentsListResponse>(
      appointmentsEndpoints.list({
        appointment_from_date: dateStr,
        appointment_to_date: dateStr,
        status: "scheduled",
        sort: "appointment_date",
        direction: "asc",
        per_page: APPOINTMENTS_PAGE_SIZE,
      }),
    );
    if (!response.success || !response.data) {
      throw new Error(response.message || t("failedToFetchAppointments"));
    }
    return transformAppointments(response.data.data ?? []);
  };

  const applyLeaveBreakFromBox = async () => {
    setApplyBoxLoading(true);
    try {
      const date = applyBoxDate;
      const dateStr = date.format("YYYY-MM-DD");
      const dayAppointments = await getBookedAppointmentsForDay(dateStr);
      // Owner only; omitted (not false) otherwise so older backends are unaffected.
      const closurePayload =
        canCloseBusiness && applyBoxClosesBusiness
          ? { closes_business: true }
          : {};

      // With a team, the owner's own time off (not a closure) only takes the
      // owner off: only their visits and unassigned ones stand in the way.
      // Rows without staff info keep the old whole-day check.
      const ownerStaffId =
        staffOptions.find((option) => option.isOwner)?.staffId ?? null;
      const blockingAppointments =
        canCloseBusiness && !applyBoxClosesBusiness
          ? dayAppointments.filter((item) => {
              const appt = item.originalAppointment;
              return (
                appt.staffId == null ||
                appt.staffIsOwner === true ||
                (ownerStaffId != null && appt.staffId === ownerStaffId)
              );
            })
          : dayAppointments;

      if (applyBoxType === "leave") {
        if (blockingAppointments.length > 0) {
          showBanner(
            t("apiFailed") || "Error",
            t("cannotCloseDayWithAppointments"),
            "error",
            3000,
          );
          return;
        }

        const body = {
          start_date: dateStr,
          end_date: dateStr,
          start_time: null,
          end_time: null,
          type: "leave" as const,
          ...closurePayload,
        };
        const response = await ApiService.post<{
          success: boolean;
          message?: string;
        }>(staffEndpoints.leaves, body);
        if (response.success) {
          showBanner(
            t("success") || "Success",
            response.message || t("applyLeaveLeaveApplied"),
            "success",
            2500,
          );
          setApplyBoxVisible(false);
          fetchLeaves();
        } else {
          showBanner(
            t("apiFailed") || "Error",
            (response as { message?: string }).message ||
              t("applyLeaveLeaveFailed"),
            "error",
            2500,
          );
        }
      } else {
        const startMinutes =
          applyBoxSlotHour * 60 + applyBoxBreakStartMinutes;
        const endMinutes = applyBoxBreakEndHour * 60 + applyBoxBreakEndMinutes;

        if (startMinutes < firstOpenMinute(applyBoxDate)) {
          showBanner(
            t("calSlotPassed"),
            t("calBreakTimePassed"),
            "error",
            2500,
          );
          return;
        }

        if (endMinutes <= startMinutes) {
          showBanner(
            t("apiFailed") || "Error",
            t("endTimeMustBeGreater"),
            "error",
            2500,
          );
          return;
        }

        const conflictingAppointments = findBreakConflictingAppointments(
          blockingAppointments,
          startMinutes,
          endMinutes,
        );
        if (conflictingAppointments.length > 0) {
          const conflict = conflictingAppointments[0];
          showBanner(
            t("apiFailed") || "Error",
            t("breakOverlapsAppointment", {
              client: conflict.client_name || t("appointment"),
              service: conflict.title || t("service"),
              time: formatMinutesLabel(conflict.start_minutes),
            }),
            "error",
            3500,
          );
          return;
        }

        const body = {
          start_date: dateStr,
          end_date: dateStr,
          start_time: toApiTime(applyBoxSlotHour, applyBoxBreakStartMinutes),
          end_time: toApiTime(applyBoxBreakEndHour, applyBoxBreakEndMinutes),
          type: "break" as const,
          ...closurePayload,
        };
        const response = await ApiService.post<{
          success: boolean;
          message?: string;
        }>(staffEndpoints.leaves, body);
        if (response.success) {
          showBanner(
            t("success") || "Success",
            response.message || t("breakApplied"),
            "success",
            2500,
          );
          setApplyBoxVisible(false);
          fetchLeaves();
        } else {
          showBanner(
            t("apiFailed") || "Error",
            (response as { message?: string }).message ||
              t("applyLeaveBreakFailed"),
            "error",
            2500,
          );
        }
      }
    } catch (error: unknown) {
      showBanner(
        t("apiFailed") || "Error",
        (error as { message?: string })?.message ||
          t("applyLeaveSomethingWrong"),
        "error",
        2500,
      );
    } finally {
      setApplyBoxLoading(false);
    }
  };

  const openAppointment = (appointment: CalendarAppointment) => {
    router.push({
      pathname: "/(main)/bookingDetailsById",
      params: {
        bookingId: appointment.id,
      },
    });
  };

  const handleColumnPress = (
    day: dayjs.Dayjs,
    event: GestureResponderEvent,
  ) => {
    if (!canManageLeaves) return;

    if (applyBoxVisible || leaveDetailBoxVisible || slotMenu) {
      closeOverlays();
      return;
    }

    // Closed day: tap anywhere on the shaded column opens cancel/detail box.
    const closedLeave = getLeaveForDay(day);
    if (closedLeave) {
      if (!day.isSame(selectedDate, "day")) {
        setSelectedDate(day);
      }
      openLeaveDetailBox(closedLeave, event);
      return;
    }

    // Past days: select the column only (no break/leave apply box).
    if (day.isBefore(today, "day")) {
      if (!day.isSame(selectedDate, "day")) {
        setSelectedDate(day);
      }
      return;
    }

    // Snap click Y to the nearest 30-minute slot in that day column.
    const rawMinutes =
      GRID_START_HOUR * 60 +
      Math.max(0, (event.nativeEvent.locationY / hourHeight) * 60);
    const maxStart = 24 * 60 - SLOT_INTERVAL_MINUTES;
    const snapped = Math.min(
      maxStart,
      Math.floor(rawMinutes / SLOT_INTERVAL_MINUTES) * SLOT_INTERVAL_MINUTES,
    );

    // Owner and staff can book a customer in here or take time off (staff
    // book for themselves, client 12-10). A slot that already started gets
    // the "time has passed" box, for both.
    const slotPassed = day.isSame(today, "day") && snapped <= nowMinutes;
    if (isOwner || userRole === "staff" || slotPassed) {
      setAnchorFromEvent(event);
      if (!day.isSame(selectedDate, "day")) {
        setSelectedDate(day);
      }
      setSlotMenu({ day, minutes: snapped });
      if (isOwner) loadDealHours();
      return;
    }

    openApplyBox("break", snapped, day, event);
  };

  const openNewAppointment = () => {
    if (!slotMenu) return;
    const { day, minutes } = slotMenu;
    setSlotMenu(null);
    refreshAppointmentsOnReturn.current = true;
    router.push({
      pathname: "/(main)/addAppointment" as any,
      params: {
        date: day.format("YYYY-MM-DD"),
        time: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
        // Preselect the barber whose calendar is on screen.
        ...(staffFilterId !== "all" ? { staff_id: String(staffFilterId) } : {}),
      },
    });
  };

  /**
   * Post a Deal from the slot menu. A time the salon (or the barber on screen)
   * isn't open is refused here with the reason, not after 4 steps (11-06).
   */
  const openPostDealFromMenu = async () => {
    if (!slotMenu) return;
    const { day, minutes } = slotMenu;
    setSlotMenu(null);
    // Deals need a plan (user 11-05)
    if (!ensureCanPostDeals()) return;
    const date = day.format("YYYY-MM-DD");
    const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    const staffParam: Record<string, string> =
      staffFilterId !== "all" ? { staff_id: String(staffFilterId) } : {};

    const hours = await Promise.race([
      loadDealHours(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    // No hours (offline / slow) → let the Post a Deal screen check it.
    const now = hours ? salonNow(null, hours.timezone) : null;
    const problem =
      hours && now
        ? checkSlot(
            {
              date,
              time,
              hours,
              now,
              staffId: staffFilterId !== "all" ? Number(staffFilterId) : null,
              staffName:
                staffOptions.find((o) => o.staffId === staffFilterId)?.name ??
                null,
            },
            t,
          )
        : null;

    if (!problem) {
      router.push({
        pathname: "/(main)/postDeal" as any,
        params: { date, time, ...staffParam },
      });
      return;
    }
    setDealBlock({
      date,
      time,
      problem,
      params: {
        // A passed day isn't in the date strip — start on today.
        ...(now && date >= now.day ? { date } : {}),
        ...staffParam,
      },
    });
  };

  /** Past slot's only action: same "close the day" box as Manage Availability */
  const openCloseDayFromMenu = () => {
    if (!slotMenu) return;
    openApplyBox("leave", undefined, slotMenu.day, undefined, true);
    if (canCloseBusiness) setApplyBoxClosesBusiness(true);
  };

  const openTimeOffFromMenu = () => {
    if (!slotMenu) return;
    const { day, minutes } = slotMenu;
    openApplyBox("break", minutes, day, undefined, true);
  };

  const MAX_DAY_LANES = 3;

  const openOverlapList = (
    dateStr: string,
    startMinutes: number,
    anchorTop: number,
  ) => {
    const dayAppts = appointmentsByDate[dateStr] ?? [];
    const clusterAppts = dayAppts.filter((a) => {
      const aEnd = a.start_minutes + Math.max(a.duration_minutes, SLOT_INTERVAL_MINUTES);
      const bEnd = startMinutes + SLOT_INTERVAL_MINUTES;
      return a.start_minutes < bEnd && aEnd > startMinutes;
    }).sort((a, b) => a.start_minutes - b.start_minutes);
    setOverlapListItems(clusterAppts);
    setOverlapListAnchorTop(anchorTop);
    setOverlapListVisible(true);
  };

  const renderCompactBlock = (positioned: PositionedAppointment) => {
    const { appointment, top, height, column, totalColumns } = positioned;
    const cancelled = isCancelled(appointment);
    const palette = cancelled ? cancelledPalette : getPalette(appointment.id);
    const isCompact = viewMode === "week";
    const hasOverlap = totalColumns > 1;

    // Week view: show only first card full-width with "+N" badge → tap goes to day view & scrolls to slot.
    if (isCompact && hasOverlap && column > 0) return null;

    // Day view: cap at MAX_DAY_LANES. Cards beyond that are hidden but accessible via "+N" popup.
    if (!isCompact && column >= MAX_DAY_LANES) return null;

    const visibleCols = isCompact && hasOverlap
      ? 1
      : Math.min(totalColumns, isCompact ? 1 : MAX_DAY_LANES);
    const widthPercent = 100 / visibleCols;
    const leftPercent = (isCompact && hasOverlap) ? 0 : column * widthPercent;

    const dayOverflow = !isCompact && totalColumns > MAX_DAY_LANES;
    const isLastVisibleLane = dayOverflow && column === MAX_DAY_LANES - 1;

    let extraCount = 0;
    if (isCompact && hasOverlap) {
      extraCount = totalColumns - 1;
    } else if (isLastVisibleLane) {
      extraCount = totalColumns - MAX_DAY_LANES;
    }

    // Fit text to the box (short bookings / small phones / big fonts)
    const weekLines = [
      fontSize.size9 * 1.35,
      fontSize.size8 * 1.35,
      ...(cancelled ? [] : [fontSize.size8 * 1.35]),
    ];
    const dayLines = [fontSize.size14 * 1.3, fontSize.size12 * 1.3];
    const fit = isCompact
      ? fitBlockText(
          height,
          weekLines,
          moderateHeightScale(4),
          moderateHeightScale(2),
          1,
        )
      : fitBlockText(
          height,
          dayLines,
          moderateHeightScale(8),
          moderateHeightScale(3),
          1,
          moderateHeightScale(2),
        );
    const fz = (size: number) => ({
      fontSize: size * fit.scale,
      lineHeight: size * 1.3 * fit.scale,
    });
    const fzWeek = (size: number) => ({
      fontSize: size * fit.scale,
      lineHeight: size * 1.35 * fit.scale,
    });

    const handlePress = () => {
      if ((isCompact && hasOverlap) || (isLastVisibleLane && extraCount > 0)) {
        openOverlapList(appointment.date, appointment.start_minutes, top);
      } else {
        openAppointment(appointment);
      }
    };

    return (
      <View
        key={appointment.id}
        style={[
          styles.blockWrapper,
          {
            top,
            height,
            left: `${leftPercent}%` as `${number}%`,
            width: `${widthPercent}%` as `${number}%`,
          },
        ]}
      >
        <View style={styles.blockBase}>
        <TouchableOpacity
          style={[
            styles.block,
            !isCompact && styles.blockDetailed,
            { backgroundColor: palette.bg, borderLeftColor: palette.accent },
            { paddingVertical: fit.pad },
            !isCompact && fit.pad !== moderateHeightScale(8) && { gap: 0 },
          ]}
          activeOpacity={0.8}
          onPress={handlePress}
        >
          {isCompact ? (
            <>
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                style={[
                  styles.blockClient,
                  cancelled && { color: theme.red },
                  // No room for the "CANCELLED" line → strike the name
                  cancelled && fit.lines < 2 && { textDecorationLine: "line-through" },
                  { fontFamily: fonts.fontBold },
                  fzWeek(fontSize.size9),
                ]}
              >
                {appointment.client_name}
              </Text>
              {fit.lines >= 2 && (
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                  style={[
                    styles.blockService,
                    cancelled && styles.cancelledLabel,
                    fzWeek(fontSize.size8),
                  ]}
                >
                  {cancelled ? t("cancelled").toUpperCase() : appointment.title}
                </Text>
              )}
              {!cancelled && fit.lines >= 3 && (
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                  style={[styles.blockService, fzWeek(fontSize.size8)]}
                >
                  {appointment.duration}
                </Text>
              )}
            </>
          ) : (
            <>
              <View style={styles.blockHeaderRow}>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                  style={[
                    styles.blockClientDetailed,
                    cancelled && { color: theme.red },
                    cancelled && fit.lines < 2 && { textDecorationLine: "line-through" },
                    fz(fontSize.size14),
                  ]}
                >
                  {appointment.client_name}
                </Text>
                {visibleCols === 1 && (
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                    style={[styles.blockTimeRange, fz(fontSize.size12)]}
                  >
                    {`${formatShortTimeLabel(appointment.start_minutes)} – ${formatMinutesLabel(
                      (appointment.start_minutes + appointment.duration_minutes) % (24 * 60),
                    )}`}
                  </Text>
                )}
              </View>
              {fit.lines >= 2 && (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                  style={[
                    styles.blockServiceDetailed,
                    cancelled && styles.cancelledLabel,
                    { flex: 1 },
                    fz(fontSize.size12),
                  ]}
                >
                  {cancelled ? t("cancelled").toUpperCase() : toTitleCase(appointment.title)}
                </Text>
                {!cancelled && (
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
                    style={[styles.blockTimeRange, fz(fontSize.size12)]}
                  >
                    {appointment.duration}
                  </Text>
                )}
              </View>
              )}
            </>
          )}
          {extraCount > 0 && (
            <View style={styles.overlapBadge}>
              <Text style={styles.overlapBadgeText}>+{extraCount}</Text>
            </View>
          )}
        </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderPositionedBlock = (positioned: PositionedAppointment) =>
    renderCompactBlock(positioned);

  const renderListCard = (appointment: CalendarAppointment) => {
    const cancelled = isCancelled(appointment);
    const palette = cancelled ? cancelledPalette : getPalette(appointment.id);
    const startTime = minutesToClock(appointment.start_minutes);
    const period = startTime.format("A");
    const timeStr = startTime.format("h:mm");
    return (
      <TouchableOpacity
        key={appointment.id}
        style={[
          styles.listCard,
          { backgroundColor: palette.bg, borderLeftColor: palette.accent },
        ]}
        activeOpacity={0.8}
        onPress={() => openAppointment(appointment)}
      >
        <View style={styles.listCardRow}>
          <View style={styles.listCardTimeWrap}>
            <Text
              style={[
                styles.listCardTime,
                cancelled && { color: theme.red },
              ]}
            >
              {timeStr}
            </Text>
            <Text style={styles.listCardPeriod}>{period}</Text>
          </View>
          <View style={styles.listCardContent}>
            <Text
              numberOfLines={1}
              style={[
                styles.listCardName,
                cancelled && { color: theme.red },
              ]}
            >
              {appointment.originalAppointment.user}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.listCardService,
                cancelled && styles.cancelledLabel,
              ]}
            >
              {cancelled ? t("cancelled").toUpperCase() : appointment.title}
            </Text>
          </View>
          <MaterialIcons
            name="chevron-right"
            size={iconScale(22)}
            color={cancelled ? theme.red : theme.lightGreen}
          />
        </View>
      </TouchableOpacity>
    );
  };

  const renderDayColumn = (day: dayjs.Dayjs, columnWidth?: number) => {
    const dateStr = day.format("YYYY-MM-DD");
    const positionedList = layoutByDate[dateStr] ?? [];
    const isSelectedDay = day.isSame(selectedDate, "day");
    const dayLeave = getLeaveForDay(day);
    const dayBreaks = getBreakBlocksForDay(day);
    const showClosedOverlay = !!dayLeave;

    return (
      <View
        key={dateStr}
        style={[
          styles.dayColumn,
          columnWidth ? { width: columnWidth } : { flex: 1 },
          { height: gridHeight },
          viewMode === "week" && isSelectedDay && styles.dayColumnSelected,
        ]}
      >
        {/* Empty-slot tap target: appointments/breaks sit above and keep their own presses. */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={(event) => handleColumnPress(day, event)}
        />

        {dayBreaks.map((block) => {
          const top =
            ((block.startMinutes - GRID_START_HOUR * 60) / 60) * hourHeight;
          const height = Math.max(
            ((block.endMinutes - block.startMinutes) / 60) * hourHeight,
            heightScale(20),
          );
          return (
            <TouchableOpacity
              key={`break-${dateStr}-${block.leave.id}`}
              style={[styles.breakBlock, { top, height }]}
              activeOpacity={0.8}
              onPress={(event) => openLeaveDetailBox(block.leave, event)}
            >
              <Text style={styles.leaveLabelText} numberOfLines={1}>
                {t(leaveBadgeLabelKey(block.leave, isOwner))}
              </Text>
            </TouchableOpacity>
          );
        })}

        {(dealsByDate[dateStr] ?? []).map((deal) => {
          const { start, end } = dealMinutes(deal);
          const top = ((start - GRID_START_HOUR * 60) / 60) * hourHeight;
          const height = Math.max(((end - start) / 60) * hourHeight, heightScale(20));
          const paused = deal.status === "paused";
          return (
            // Taps fall through to the column -> slot menu shows the deal.
            <View
              key={`deal-${deal.id}`}
              pointerEvents="none"
              style={[styles.dealBand, paused && styles.dealBandPaused, { top, height }]}
            >
              {viewMode === "day" ? (
                <View style={styles.dealBandTag}>
                  <MaterialIcons
                    name="local-offer"
                    size={iconScale(11)}
                    color={theme.orangeBrownText}
                  />
                  <Text style={styles.dealBandText} numberOfLines={1}>
                    {`${paused ? t("calDealPaused") : t("calDealLive")} · $${deal.offer_price}`}
                  </Text>
                </View>
              ) : (
                <MaterialIcons
                  name="local-offer"
                  size={iconScale(10)}
                  color={theme.orangeBrownText}
                  style={{ margin: moderateWidthScale(2) }}
                />
              )}
            </View>
          );
        })}

        {positionedList.map((positioned) => renderPositionedBlock(positioned))}

        {showClosedOverlay && dayLeave ? (
          <>
            <Pressable
              style={styles.closedTint}
              onPress={(event) => openLeaveDetailBox(dayLeave, event)}
            />
            <TouchableOpacity
              style={styles.closedChip}
              activeOpacity={0.8}
              onPress={(event) => openLeaveDetailBox(dayLeave, event)}
            >
              <Text numberOfLines={1} style={styles.leaveLabelText}>
                {t(leaveBadgeLabelKey(dayLeave, isOwner))}
              </Text>
            </TouchableOpacity>
          </>
        ) : null}
      </View>
    );
  };

  const renderDayCell = (day: dayjs.Dayjs, fixedWidth?: number) => {
    const dateStr = day.format("YYYY-MM-DD");
    const hasAppointments = (appointmentsByDate[dateStr] ?? []).length > 0;
    const isSelected = day.isSame(selectedDate, "day");
    const isToday = day.isSame(today, "day");

    const circleStyle = isSelected
      ? styles.dayNumberSelected
      : isToday
        ? styles.dayNumberToday
        : null;

    const textColor = isSelected
      ? theme.white
      : isToday
        ? theme.selectCard
        : theme.darkGreen;

    const textWeight = isSelected || isToday
      ? fonts.fontBold
      : fonts.fontMedium;

    return (
      <TouchableOpacity
        key={dateStr}
        style={[styles.dayCell, fixedWidth ? { width: fixedWidth } : { flex: 1 }]}
        activeOpacity={0.7}
        onPress={() => {
          closeOverlays();
          setSelectedDate(day);
        }}
      >
        <Text style={styles.dayName}>{day.format("ddd")}</Text>
        <View style={[styles.dayNumberContainer, circleStyle]}>
          <Text
            key={`${dateStr}-${isSelected ? "s" : isToday ? "t" : "d"}`}
            style={{
              fontSize: fontSize.size16,
              fontFamily: textWeight,
              color: textColor,
              textAlign: "center" as const,
              includeFontPadding: false,
            }}
          >
            {day.format("D")}
          </Text>
        </View>
        {hasAppointments ? (
          <View style={styles.dayDot} />
        ) : (
          <View style={styles.dayDotPlaceholder} />
        )}
      </TouchableOpacity>
    );
  };

  const renderWeekDayCell = (day: dayjs.Dayjs) => {
    const dateStr = day.format("YYYY-MM-DD");
    const isSelected = day.isSame(selectedDate, "day");
    const isToday = day.isSame(today, "day");

    const textColor = isSelected
      ? theme.white
      : isToday
        ? theme.selectCard
        : theme.darkGreen;

    const textWeight = isSelected || isToday
      ? fonts.fontBold
      : fonts.fontMedium;

    return (
      <TouchableOpacity
        key={dateStr}
        style={{
          flex: 1,
          alignItems: "center",
          borderLeftWidth: 1,
          borderLeftColor: theme.borderLight,
        }}
        activeOpacity={0.7}
        onPress={() => {
          closeOverlays();
          setSelectedDate(day);
        }}
      >
        <View
          key={`wc-${dateStr}-${isSelected ? "s" : isToday ? "t" : "d"}`}
          style={[
            styles.weekDayCellPill,
            isSelected && styles.weekDayCellPillSelected,
            isToday && !isSelected && styles.weekDayCellPillToday,
          ]}
        >
          <Text
            style={{
              fontSize: fontSize.size11,
              fontFamily: isSelected ? fonts.fontBold : fonts.fontSemiBold,
              color: textColor,
              textAlign: "center" as const,
              includeFontPadding: false,
            }}
          >
            {day.format("ddd")}
          </Text>
          <Text
            style={{
              fontSize: 10,
              fontFamily: textWeight,
              color: textColor,
              textAlign: "center" as const,
              includeFontPadding: false,
              marginTop: moderateHeightScale(1),
            }}
          >
            {day.format("MMM D")}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderTimeGrid = (columnWidth?: number, gutterWidth?: number) => {
    const gw = gutterWidth ?? TIME_GUTTER_WIDTH;
    return (
    <ScrollView
      ref={scrollViewRef}
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        paddingTop: moderateHeightScale(8),
        paddingBottom: moderateHeightScale(80),
      }}
    >
      <View style={[styles.gridRow, { height: gridHeight }]}>
        <View style={[styles.timeGutter, { height: gridHeight, width: gw }]}>
          {hours.map((hour, index) => (
            <Text
              key={hour}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={BLOCK_FONT_SCALE_CAP}
              style={[
                styles.hourLabel,
                { top: index * hourHeight - moderateHeightScale(6) },
              ]}
            >
              {formatHourLabel(hour)}
            </Text>
          ))}
          {showNowLine && (
            <View
              style={[
                styles.nowPill,
                { top: nowTop - moderateHeightScale(8) },
              ]}
            >
              <Text style={styles.nowPillText}>
                {formatShortTimeLabel(nowMinutes)}
              </Text>
            </View>
          )}
        </View>

        <View style={[styles.columnsArea, { height: gridHeight }]}>
          {hours.map((hour, index) => (
            <React.Fragment key={`line-${hour}`}>
              <View
                pointerEvents="none"
                style={[styles.hourLine, { top: index * hourHeight }]}
              />
              {viewMode === "week" && index < hours.length - 1 && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.halfHourLine,
                    { top: index * hourHeight + hourHeight / 2 },
                  ]}
                />
              )}
            </React.Fragment>
          ))}

          <View style={[styles.columnsRow, { height: gridHeight }]}>
            {gridDays.map((day) => renderDayColumn(day, columnWidth))}
          </View>

          {showNowLine && (
            <View
              pointerEvents="none"
              style={[styles.nowLine, { top: nowTop }]}
            >
              <View style={styles.nowDot} />
            </View>
          )}
        </View>
      </View>
    </ScrollView>
    );
  };

  // Header keeps the same gutter offset as the grid so each day sits right on
  // top of its own column.
  const renderWeekView = () => (
    <View style={{ flex: 1 }}>
      <View style={styles.daysStrip}>
        {showStaffFilter ? (
          <TouchableOpacity
            style={styles.weekStaffGutter}
            activeOpacity={0.8}
            onPress={() => {
              closeOverlays();
              setStaffPickerVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={selectedStaffOption?.name ?? t("earningsAllStaff")}
          >
            <Ionicons
              name="people-outline"
              size={iconScale(14)}
              color={theme.darkGreen}
            />
            <Text style={styles.weekStaffGutterText} numberOfLines={2}>
              {selectedStaffOption?.name
                ? selectedStaffOption.name.split(" ")[0]
                : t("earningsAllStaff") || "All staff"}
            </Text>
            <Ionicons
              name="chevron-down"
              size={iconScale(10)}
              color={theme.darkGreen}
            />
          </TouchableOpacity>
        ) : (
          <View style={{ width: WEEK_GUTTER_WIDTH }} />
        )}
        {week.map((day) => renderWeekDayCell(day))}
      </View>
      {renderTimeGrid(undefined, WEEK_GUTTER_WIDTH)}
    </View>
  );

  const renderDayView = () => (
    <View style={{ flex: 1 }}>
      {renderTimeGrid()}
    </View>
  );

  const renderMonthView = () => (
    <ScrollView
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: moderateHeightScale(80) }}
    >
      <View style={styles.monthWeekdaysRow}>
        {monthWeeks[0]?.map((day) => (
          <Text key={`wd-${day.format("dd")}`} style={styles.monthWeekdayText}>
            {day.format("ddd")}
          </Text>
        ))}
      </View>

      {monthWeeks.map((weekRow) => (
        <View key={`row-${weekRow[0].format("YYYY-MM-DD")}`} style={styles.monthRow}>
          {weekRow.map((day) => {
            const dateStr = day.format("YYYY-MM-DD");
            const dayAppts = appointmentsByDate[dateStr] ?? [];
            const count = dayAppts.length;
            const hasLeaveOrClose = leaveDotDates.has(dateStr);
            const isCurrentMonth = day.isSame(selectedDate, "month");
            const isSelectedDay = day.isSame(selectedDate, "day");
            const isToday = day.isSame(today, "day");
            return (
              <TouchableOpacity
                key={dateStr}
                style={[
                  styles.monthCell,
                  isSelectedDay && styles.monthCellSelected,
                ]}
                activeOpacity={0.7}
                onPress={() => {
                  closeOverlays();
                  setSelectedDate(day);
                  setWeek(getWeekDays(day));
                }}
              >
                <View
                  style={[
                    styles.monthDateCircle,
                    isSelectedDay && styles.monthDateCircleSelected,
                    isToday && !isSelectedDay && styles.monthDateCircleTodayRing,
                  ]}
                >
                  <Text
                    key={`m-${dateStr}-${isSelectedDay ? "s" : isToday ? "t" : "d"}`}
                    style={{
                      fontSize: fontSize.size12,
                      fontFamily: isSelectedDay || isToday ? fonts.fontBold : fonts.fontMedium,
                      color: isSelectedDay
                        ? theme.white
                        : isToday
                          ? theme.selectCard
                          : !isCurrentMonth
                            ? theme.lightGreen4
                            : theme.darkGreen,
                      includeFontPadding: false,
                    }}
                  >
                    {day.format("D")}
                  </Text>
                </View>
                {(count > 0 || hasLeaveOrClose) && (
                  <View style={styles.monthDotsRow}>
                    {hasLeaveOrClose && (
                      <View style={styles.monthLeaveDot} />
                    )}
                    {dayAppts.slice(0, 4).map((appt, dotIndex) => {
                      const dotPalette = getApptPalette(appt);
                      return (
                        <View
                          key={`dot-${dateStr}-${dotIndex}`}
                          style={[
                            styles.monthDot,
                            { backgroundColor: dotPalette.accent },
                          ]}
                        />
                      );
                    })}
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}

      <View style={styles.monthListHeaderRow}>
        <Text style={styles.monthListHeaderText}>
          {selectedDate.format("ddd, MMM D, YYYY")}
        </Text>
        {selectedDayAppointments.length > 0 && (
          <Text style={styles.monthListCountText}>
            {selectedDayAppointments.length}{" "}
            {selectedDayAppointments.length === 1
              ? t("appointment") || "Appointment"
              : t("appointments") || "Appointments"}
          </Text>
        )}
      </View>

      {selectedDayAppointments.length > 0 ? (
        selectedDayAppointments.map((appointment) => renderListCard(appointment))
      ) : (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>
            {t("noAppointmentsToDisplay")}
          </Text>
        </View>
      )}
    </ScrollView>
  );

  return (
    <View style={[styles.container, fullscreen && { paddingTop: insets.top }]}>
      {!fullscreen && <DashboardHeader />}
      <View style={styles.content}>
        {/* Toolbar: view switcher */}
        <View style={[styles.toolbar, fullscreen && { paddingHorizontal: moderateWidthScale(10) }]}>
          {fullscreen && (
            <TouchableOpacity
              onPress={() => router.back()}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={{ marginRight: moderateWidthScale(8) }}
            >
              <Feather name="minimize-2" size={iconScale(18)} color={theme.darkGreen} />
            </TouchableOpacity>
          )}
          <View style={styles.segmentGroup}>
            {(["day", "week", "month"] as ViewMode[]).map((mode) => (
              <TouchableOpacity
                key={mode}
                style={[
                  styles.segment,
                  viewMode === mode && styles.segmentActive,
                ]}
                activeOpacity={0.8}
                onPress={() => {
                  closeOverlays();
                  setViewMode(mode);
                }}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.segmentText,
                    viewMode === mode && styles.segmentTextActive,
                  ]}
                >
                  {t(mode)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {!fullscreen && (
            <TouchableOpacity
              onPress={() => router.push("/(main)/fullscreenCalendar" as any)}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={{ marginLeft: moderateWidthScale(8) }}
            >
              <Feather name="maximize-2" size={iconScale(16)} color={theme.darkGreen} />
            </TouchableOpacity>
          )}
        </View>

        {/* Navigation: arrows + range label (day view adds staff filter inline) */}
        <View style={[viewMode === "day" ? styles.dayNavRow : styles.navRow, fullscreen && { paddingHorizontal: moderateWidthScale(4) }]}>
          <TouchableOpacity
            style={styles.arrowButton}
            activeOpacity={0.8}
            onPress={handlePrev}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather
              name="chevron-left"
              style={rtlMirror()}
              size={iconScale(24)}
              color={theme.darkGreen}
            />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.7} onPress={handleToday}>
            <Text style={styles.navRangeText}>{rangeLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.arrowButton}
            activeOpacity={0.8}
            onPress={handleNext}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather
              name="chevron-right"
              style={rtlMirror()}
              size={iconScale(24)}
              color={theme.darkGreen}
            />
          </TouchableOpacity>
          {viewMode !== "month" && loading && (
            <ActivityIndicator
              size={iconScale(14)}
              color={theme.primary}
              style={{ position: "absolute", right: moderateWidthScale(50), top: moderateHeightScale(14) }}
            />
          )}
          {viewMode === "day" && <View style={{ flex: 1 }} />}
          {viewMode === "day" && showStaffFilter && (
            <TouchableOpacity
              style={styles.staffFilterPill}
              activeOpacity={0.8}
              onPress={() => {
                closeOverlays();
                setStaffPickerVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t("earningsStaffPickerTitle")}: ${
                selectedStaffOption?.name ?? t("earningsAllStaff")
              }`}
            >
              <Ionicons
                name="people-outline"
                size={iconScale(16)}
                color={theme.darkGreen}
              />
              <Text style={styles.staffFilterPillText} numberOfLines={1}>
                {selectedStaffOption?.name ?? t("earningsAllStaff")}
              </Text>
              <Ionicons
                name="chevron-down"
                size={iconScale(14)}
                color={theme.darkGreen}
              />
            </TouchableOpacity>
          )}
        </View>

        {/* Walk-in checked-in list (today only) */}
        {viewMode === "day" &&
        !fullscreen &&
        canManageLeaves &&
        selectedDate.isSame(today, "day") ? (
          <CheckInCalendarBar
            isOwner={isOwner}
            onVisitTaken={() =>
              fetchAppointments(
                fetchFrom,
                fetchTo,
                userRole === "business" ? staffFilterId : "all",
              )
            }
          />
        ) : null}

        {/* Agenda */}
        <View style={styles.agendaContainer}>
          <GestureDetector gesture={swipeGesture}>
          <View ref={overlayContainerRef} style={{ flex: 1 }}>
            {viewMode === "month" && (
            <TouchableOpacity
              style={styles.agendaHeader}
              activeOpacity={1}
              onPress={() => {
                if (leaveDetailBoxVisible) {
                  setLeaveDetailBoxVisible(false);
                  return;
                }
                if (applyBoxVisible) {
                  setApplyBoxVisible(false);
                  return;
                }
                if (leaveForSelectedDate) {
                  openLeaveDetailBox(leaveForSelectedDate);
                }
              }}
            >
              <View style={styles.todayLabel}>
                <View style={styles.todayLabelRow}>
                  <Text style={styles.todayText} numberOfLines={1}>
                    {formatDate(selectedDate)}
                  </Text>
                  {showStaffFilter && (
                    <TouchableOpacity
                      style={styles.staffFilterPill}
                      activeOpacity={0.8}
                      onPress={() => {
                        closeOverlays();
                        setStaffPickerVisible(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${t("earningsStaffPickerTitle")}: ${
                        selectedStaffOption?.name ?? t("earningsAllStaff")
                      }`}
                    >
                      <Text style={styles.staffFilterPillText} numberOfLines={1}>
                        {selectedStaffOption?.name ?? t("earningsAllStaff")}
                      </Text>
                      <Ionicons
                        name="chevron-down"
                        size={iconScale(16)}
                        color={theme.darkGreen}
                      />
                    </TouchableOpacity>
                  )}
                  {loading && (
                    <ActivityIndicator size="small" color={theme.primary} />
                  )}
                </View>
                {canManageLeaves && leaveForSelectedDate && (
                  <TouchableOpacity
                    ref={availabilityButtonRef}
                    onPress={() => {
                      openLeaveDetailBox(leaveForSelectedDate);
                      anchorUnderAvailabilityButton();
                    }}
                    style={styles.leaveBox}
                    activeOpacity={0.7}
                  >
                    <MaterialIcons
                      name="event"
                      size={iconScale(16)}
                      color={theme.primary}
                    />
                    <Text style={styles.leaveBoxText} numberOfLines={1}>
                      {t(leaveBadgeLabelKey(leaveForSelectedDate, isOwner))}
                    </Text>
                  </TouchableOpacity>
                )}
                {canManageLeaves && !leaveForSelectedDate && !isPastDate && (
                  <TouchableOpacity
                    ref={availabilityButtonRef}
                    onPress={() => {
                      openApplyBox("leave", undefined, selectedDate);
                      anchorUnderAvailabilityButton();
                    }}
                    style={styles.manageAvailabilityButton}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.manageAvailabilityText} numberOfLines={1}>
                      {t("manageAvailability")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
            )}

            {slotMenu && (
              <Pressable
                style={styles.applyBoxOverlay}
                onPress={() => setSlotMenu(null)}
              >
                <Pressable
                  style={[
                    styles.applyBoxDropdown,
                    styles.slotMenu,
                    { top: overlayAnchor.top, left: overlayAnchor.left },
                  ]}
                  onPress={(event) => event.stopPropagation()}
                >
                  <Text style={styles.applyBoxDateText} numberOfLines={1}>
                    {`${slotMenu.day.format("ddd, MMM D")} · ${formatApplyBoxTime(
                      Math.floor(slotMenu.minutes / 60),
                      slotMenu.minutes % 60,
                    )}`}
                  </Text>
                  {slotMenu.day.isSame(today, "day") && slotMenu.minutes <= nowMinutes ? (
                    <>
                      <View style={styles.slotPassedRow}>
                        <MaterialIcons
                          name="history"
                          size={iconScale(16)}
                          color={theme.lightGreen}
                        />
                        <Text style={styles.slotPassedText} numberOfLines={1}>
                          {t("calSlotPassed")}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.slotMenuRow}
                        onPress={openCloseDayFromMenu}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                      >
                        <MaterialIcons
                          name="event-busy"
                          size={iconScale(16)}
                          color={theme.darkGreen}
                        />
                        <Text style={styles.slotMenuText} numberOfLines={1}>
                          {isOwner ? t("calCloseDay") : t("tOffDayOff")}
                        </Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <>
                  <TouchableOpacity
                    style={[styles.slotMenuRow, styles.slotMenuRowPrimary]}
                    onPress={openNewAppointment}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <MaterialIcons
                      name="event-available"
                      size={iconScale(16)}
                      color={theme.white}
                    />
                    <Text
                      style={[styles.slotMenuText, styles.slotMenuTextPrimary]}
                      numberOfLines={1}
                    >
                      {t("calNewAppointment")}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.slotMenuRow}
                    onPress={openTimeOffFromMenu}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <MaterialIcons
                      name="free-breakfast"
                      size={iconScale(16)}
                      color={theme.darkGreen}
                    />
                    <Text style={styles.slotMenuText} numberOfLines={1}>
                      {t("calBreakTimeOff")}
                    </Text>
                  </TouchableOpacity>
                  {isOwner && dealAtSlot && (
                    <TouchableOpacity
                      style={styles.slotDealRow}
                      onPress={() => {
                        setSlotMenu(null);
                        router.push("/(main)/myDeals" as any);
                      }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                    >
                      <MaterialIcons
                        name="local-offer"
                        size={iconScale(16)}
                        color={theme.orangeBrownText}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.slotDealTitle} numberOfLines={1}>
                          {dealAtSlot.status === "paused"
                            ? t("calDealPausedHere")
                            : t("calDealLiveHere")}
                        </Text>
                        <Text style={styles.slotDealSub} numberOfLines={1}>
                          {[
                            dealAtSlot.service.name,
                            dealAtSlot.staff?.name,
                            `$${dealAtSlot.offer_price}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </View>
                      <MaterialIcons
                        name="chevron-right"
                        size={iconScale(16)}
                        color={theme.orangeBrownText}
                      />
                    </TouchableOpacity>
                  )}
                  {isOwner && (!dealAtSlot || canPostBesideDeal) && (
                    <TouchableOpacity
                      style={styles.slotMenuRow}
                      onPress={openPostDealFromMenu}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                    >
                      <MaterialIcons
                        name="local-offer"
                        size={iconScale(16)}
                        color={theme.darkGreen}
                      />
                      <Text style={styles.slotMenuText} numberOfLines={1}>
                        {t("sdPostADeal")}
                      </Text>
                    </TouchableOpacity>
                  )}
                    </>
                  )}
                </Pressable>
              </Pressable>
            )}

            {applyBoxVisible && (
              <Pressable
                style={styles.applyBoxOverlay}
                onPress={() => setApplyBoxVisible(false)}
              >
                <Pressable
                  style={[
                    styles.applyBoxDropdown,
                    {
                      top: overlayAnchor.top,
                      left: overlayAnchor.left,
                    },
                  ]}
                  onPress={(event) => event.stopPropagation()}
                >
                  <View style={styles.applyBoxHeaderRow}>
                    <Text style={styles.applyBoxDateText}>
                      {applyBoxDate.format("MM/DD/YYYY")}
                    </Text>
                    <TouchableOpacity
                      style={styles.applyBoxCloseBtn}
                      onPress={() => setApplyBoxVisible(false)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      activeOpacity={0.7}
                    >
                      <MaterialIcons
                        name="close"
                        size={iconScale(14)}
                        color={theme.text}
                      />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.applyBoxHint}>
                    {canCloseBusiness
                      ? t("tOffBoxHintTeam")
                      : t("takeBreakOrCloseDay")}
                  </Text>
                  <View style={styles.applyBoxRow}>
                    <TouchableOpacity
                      style={styles.applyBoxRadioRow}
                      onPress={() => selectApplyBoxType("leave")}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.applyBoxRadioOuter,
                          applyBoxType === "leave" &&
                            styles.applyBoxRadioOuterSelected,
                        ]}
                      >
                        {applyBoxType === "leave" && (
                          <View style={styles.applyBoxRadioInner} />
                        )}
                      </View>
                      {/* With a team, the owner's leave is their own day off;
                          closing the business is the checkbox below. */}
                      <Text style={styles.applyBoxOptionText}>
                        {canCloseBusiness ? t("tOffDayOff") : t("close")}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.applyBoxRadioRow,
                        !applyBoxBreakHasRoom && { opacity: 0.4 },
                      ]}
                      onPress={() => selectApplyBoxType("break")}
                      disabled={!applyBoxBreakHasRoom}
                      activeOpacity={0.7}
                      accessibilityState={{ disabled: !applyBoxBreakHasRoom }}
                    >
                      <View
                        style={[
                          styles.applyBoxRadioOuter,
                          applyBoxType === "break" &&
                            styles.applyBoxRadioOuterSelected,
                        ]}
                      >
                        {applyBoxType === "break" && (
                          <View style={styles.applyBoxRadioInner} />
                        )}
                      </View>
                      <Text style={styles.applyBoxOptionText}>{t("break")}</Text>
                    </TouchableOpacity>
                  </View>
                  {!applyBoxBreakHasRoom && (
                    <Text style={styles.applyBoxHint}>{t("calNoBreakRoom")}</Text>
                  )}
                  {applyBoxType === "break" && (
                    <View style={{ marginBottom: moderateHeightScale(3) }}>
                      <View
                        style={{
                          flexDirection: "row",
                          gap: moderateWidthScale(4),
                          marginBottom: moderateHeightScale(1),
                        }}
                      >
                        <Text style={[styles.applyBoxSlotLabel, { flex: 1 }]}>
                          {t("start")}
                        </Text>
                        <Text style={[styles.applyBoxSlotLabel, { flex: 1 }]}>
                          {t("end")}
                        </Text>
                      </View>
                      <View style={styles.applyBoxSlotRow}>
                        <TouchableOpacity
                          style={styles.applyBoxTimeTouch}
                          onPress={() => {
                            setApplyBoxTimePickerTarget("start");
                            setApplyBoxTimePickerVisible(true);
                          }}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.applyBoxTimeText}>
                            {formatApplyBoxTime(
                              applyBoxSlotHour,
                              applyBoxBreakStartMinutes,
                            )}
                          </Text>
                          <Feather
                            name="clock"
                            size={iconScale(10)}
                            color={theme.lightGreen}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.applyBoxTimeTouch}
                          onPress={() => {
                            setApplyBoxTimePickerTarget("end");
                            setApplyBoxTimePickerVisible(true);
                          }}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.applyBoxTimeText}>
                            {formatApplyBoxTime(
                              applyBoxBreakEndHour,
                              applyBoxBreakEndMinutes,
                            )}
                          </Text>
                          <Feather
                            name="clock"
                            size={iconScale(10)}
                            color={theme.lightGreen}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                  {canCloseBusiness && (
                    <View style={{ marginBottom: moderateHeightScale(3) }}>
                      <TouchableOpacity
                        style={styles.applyBoxClosureRow}
                        onPress={() =>
                          setApplyBoxClosesBusiness((value) => !value)
                        }
                        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                        activeOpacity={0.7}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: applyBoxClosesBusiness }}
                      >
                        <View
                          style={[
                            styles.applyBoxCheckbox,
                            applyBoxClosesBusiness &&
                              styles.applyBoxCheckboxChecked,
                          ]}
                        >
                          {applyBoxClosesBusiness && (
                            <Feather
                              name="check"
                              size={iconScale(9)}
                              color={theme.white}
                            />
                          )}
                        </View>
                        <Text style={styles.applyBoxOptionText}>
                          {t("tOffClosesBusiness")}
                        </Text>
                      </TouchableOpacity>
                      <Text style={styles.applyBoxHint}>
                        {applyBoxClosesBusiness
                          ? t("tOffClosesBusinessOnHint")
                          : t("tOffClosesBusinessOffHint")}
                      </Text>
                    </View>
                  )}
                  <View style={styles.applyBoxButtonWrap}>
                    <TouchableOpacity
                      style={styles.applyBoxButton}
                      onPress={applyLeaveBreakFromBox}
                      disabled={applyBoxLoading}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.applyBoxButtonText}>
                        {applyBoxLoading ? "..." : t("apply")}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Pressable>
              </Pressable>
            )}

            {leaveDetailBoxVisible && selectedLeave && (
              <Pressable
                style={styles.leaveDetailBoxOverlay}
                onPress={() => setLeaveDetailBoxVisible(false)}
              >
                <Pressable
                  style={[
                    styles.leaveDetailBoxDropdown,
                    {
                      top: overlayAnchor.top,
                      left: overlayAnchor.left,
                    },
                  ]}
                  onPress={(e) => e.stopPropagation()}
                >
                  <View style={styles.leaveDetailBoxHeaderRow}>
                    <Text style={styles.leaveDetailBoxDateText}>
                      {formatLeaveDetailDateOnly(
                        selectedLeave.start_date || "",
                      )}
                    </Text>
                    <TouchableOpacity
                      style={styles.leaveDetailBoxCloseBtn}
                      onPress={() => setLeaveDetailBoxVisible(false)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      activeOpacity={0.7}
                    >
                      <MaterialIcons
                        name="close"
                        size={iconScale(14)}
                        color={theme.text}
                      />
                    </TouchableOpacity>
                  </View>
                  {selectedLeave.type === "break" && (
                    <Text style={styles.leaveDetailBoxTimeText}>
                      {formatLeaveDetailTimeOnly(selectedLeave.start_time)} –{" "}
                      {formatLeaveDetailTimeOnly(selectedLeave.end_time)}
                    </Text>
                  )}
                  {selectedLeave.reason ? (
                    <View style={styles.leaveDetailBoxRow}>
                      <Text style={styles.leaveDetailBoxLabel}>
                        {t("reason")}
                      </Text>
                      <Text style={styles.leaveDetailBoxValue}>
                        {selectedLeave.reason}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.leaveDetailBoxTypeWrap}>
                    <View style={styles.leaveDetailBoxTypeBadge}>
                      <Text style={styles.leaveDetailBoxTypeBadgeText}>
                        {t(leaveBadgeLabelKey(selectedLeave, isOwner))}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.leaveDetailBoxCancelWrap}>
                    <TouchableOpacity
                      style={styles.leaveDetailBoxCancelBtn}
                      onPress={handleCancelLeaveFromBox}
                      disabled={leaveDetailCancelling}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.leaveDetailBoxCancelBtnText}>
                        {leaveDetailCancelling
                          ? "..."
                          : selectedLeave.type === "break"
                            ? t("cancelBreak")
                            : t("cancelClosedDay")}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Pressable>
              </Pressable>
            )}

            {overlapListVisible && overlapListItems.length > 0 && (
              <Pressable
                style={styles.applyBoxOverlay}
                onPress={() => setOverlapListVisible(false)}
              >
                <Pressable
                  style={[
                    styles.overlapListDropdown,
                    { top: moderateHeightScale(60) },
                  ]}
                  onPress={(e) => e.stopPropagation()}
                >
                  <View style={styles.overlapListHeader}>
                    <Text style={styles.overlapListTitle}>
                      {overlapListItems.length} {t("appointments")}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setOverlapListVisible(false)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      activeOpacity={0.7}
                    >
                      <MaterialIcons
                        name="close"
                        size={iconScale(18)}
                        color={theme.text}
                      />
                    </TouchableOpacity>
                  </View>
                  <ScrollView
                    style={styles.overlapListScroll}
                    showsVerticalScrollIndicator={false}
                  >
                    {overlapListItems.map((appt) => {
                      const apptCancelled = appt.originalAppointment?.status === "cancelled";
                      const apptPalette = apptCancelled ? cancelledPalette : getPalette(appt.id);
                      const timeLabel = minutesToClock(
                        appt.start_minutes,
                      ).format("h:mm A");
                      return (
                        <TouchableOpacity
                          key={appt.id}
                          style={[
                            styles.overlapListItem,
                            { borderLeftColor: apptPalette.accent, backgroundColor: apptPalette.bg },
                          ]}
                          activeOpacity={0.7}
                          onPress={() => {
                            setOverlapListVisible(false);
                            openAppointment(appt);
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={[styles.overlapListName, apptCancelled && { color: theme.red }]}>
                              {appt.originalAppointment?.user ?? appt.client_name}
                            </Text>
                            <Text numberOfLines={1} style={[styles.overlapListService, apptCancelled && styles.cancelledLabel]}>
                              {apptCancelled ? t("cancelled").toUpperCase() : appt.title}
                            </Text>
                          </View>
                          <Text style={styles.overlapListTime}>{timeLabel}</Text>
                          <MaterialIcons
                            name="chevron-right"
                            size={iconScale(20)}
                            color={theme.lightGreen}
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </Pressable>
              </Pressable>
            )}

            {viewMode === "month"
              ? renderMonthView()
              : viewMode === "week"
                ? renderWeekView()
                : renderDayView()}
          </View>
          </GestureDetector>
        </View>
      </View>

      <TimePickerModal
        visible={applyBoxTimePickerVisible}
        currentHours={
          applyBoxTimePickerTarget === "start"
            ? applyBoxSlotHour
            : applyBoxBreakEndHour
        }
        currentMinutes={
          applyBoxTimePickerTarget === "start"
            ? applyBoxBreakStartMinutes
            : applyBoxBreakEndMinutes
        }
        isOptionAvailable={isApplyBoxTimeOptionAvailable}
        onSelect={handleApplyBoxTimeSelect}
        onClose={() => {
          setApplyBoxTimePickerVisible(false);
          setApplyBoxTimePickerTarget(null);
        }}
      />

      {showStaffFilter && (
        <EarningsStaffPickerModal
          visible={staffPickerVisible}
          staff={staffOptions}
          selectedStaffId={staffFilterId}
          onClose={() => setStaffPickerVisible(false)}
          onSelect={setStaffFilterId}
        />
      )}

      {dealsPlanModal}
      <DealSlotBlockedModal
        block={dealBlock}
        onClose={() => setDealBlock(null)}
        onPickAnother={() => {
          const params = dealBlock?.params ?? {};
          setDealBlock(null);
          router.push({ pathname: "/(main)/postDeal" as any, params });
        }}
      />
    </View>
  );
}
