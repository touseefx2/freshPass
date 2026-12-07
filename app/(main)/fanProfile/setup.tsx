import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  type TextInputProps,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import { ToggleRow } from "@/src/components/reelFlow/detailsFields";
import { GreenActionButton } from "@/src/components/ambassador/shareReelParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import ImagePickerModal from "@/src/components/imagePickerModal";
import { FanRankBadge, formatCount } from "@/src/components/ambassador/parts";
import {
  FanAvatar,
  ReelGridTile,
  useGridTileWidth,
} from "@/src/components/ambassador/fanParts";
import {
  checkUsernameAvailable,
  fetchFanReels,
  fetchMyFanProfile,
  updateMyFanProfile,
  uploadAccountAvatar,
} from "@/src/services/fanProfileService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { LocalStorageService } from "@/src/services/storage";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { setUserDetails } from "@/src/state/slices/userSlice";
import { resolveApiImageUrl } from "@/src/utils/media";
import Logger from "@/src/services/logger";
import {
  FAN_BIO_MAX,
  FAN_DISPLAY_NAME_MAX,
  FAN_USERNAME_MAX,
  FAN_USERNAME_MIN,
  FAN_USERNAME_PATTERN,
  type FanProfile,
} from "@/src/types/fanProfile";
import type { FeedReel } from "@/src/types/reels";

const SIDE = moderateWidthScale(16);
const PREVIEW_SIDE = moderateWidthScale(32);
const PREVIEW_GAP = moderateWidthScale(6);

/**
 * Set up / edit the public fan profile (Phase 9 §2): photo (the account
 * photo), @username, display name, bio, Public toggle with privacy consent,
 * and a live preview. Saves with PUT /api/fan-profile.
 */
export default function FanProfileSetupScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isSetup = mode === "setup";
  const previewTile = useGridTileWidth(PREVIEW_SIDE, PREVIEW_GAP);

  const accountName = useAppSelector((state) => state.user.name);
  const userId = useAppSelector((state) => state.user.id);
  // Agreed already = privacy_consent_at from the server; the local copy is a
  // fallback (saved after a public save) for older servers
  const consentKey = `fanProfileConsent:${userId ?? ""}`;
  const accountPhoto = useAppSelector((state) =>
    resolveApiImageUrl(state.user.profile_image_url),
  );

  const [profile, setProfile] = useState<FanProfile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [consent, setConsent] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const scrollRef =
    useRef<React.ComponentRef<typeof KeyboardAwareScrollView>>(null);
  const usernameYRef = useRef(0);
  // The username field is at the top: bring it back into view to show its error
  const showUsernameError = (message: string | null) => {
    setUsernameError(message);
    if (message) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, usernameYRef.current - moderateHeightScale(16)),
        animated: true,
      });
    }
  };
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [previewReels, setPreviewReels] = useState<FeedReel[]>([]);
  const savingRef = useRef(false);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const mine = await fetchMyFanProfile();
      setProfile(mine);
      setUsername(mine.username);
      setDisplayName(
        mine.display_name ?? (accountName ?? "").slice(0, FAN_DISPLAY_NAME_MAX),
      );
      setBio(mine.bio ?? "");
      // Setting up means going public; editing keeps the current choice
      setIsPublic(isSetup ? true : mine.is_public);
      if (mine.privacy_consent_at) {
        setConsent(true);
      } else if (mine.is_public && userId != null) {
        const agreed = await LocalStorageService.getItem(consentKey);
        if (agreed === "1") setConsent(true);
      }
      if (mine.username) {
        fetchFanReels(mine.username, null, 3)
          .then((r) => setPreviewReels(r.reels.slice(0, 3)))
          .catch(() => setPreviewReels([]));
      }
    } catch (err) {
      Logger.error("Fan profile load failed:", err);
      setLoadError(true);
    }
    // accountName only pre-fills once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consentKey, isSetup, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const trimmedUsername = username.trim();
  const localUsernameError = !trimmedUsername
    ? t("fanUsernameRequired")
    : trimmedUsername.length < FAN_USERNAME_MIN
      ? t("fanUsernameTooShort", { count: FAN_USERNAME_MIN })
      : !FAN_USERNAME_PATTERN.test(trimmedUsername)
        ? t("fanUsernameChars")
        : null;
  const needsConsent = isPublic && !consent;

  // Live availability (GET /api/fan-profile/username-available), checked a
  // moment after typing stops. The member's own name counts as available.
  const [availability, setAvailability] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const savedUsername = profile?.username ?? "";
  useEffect(() => {
    if (
      !profile ||
      localUsernameError ||
      trimmedUsername.toLowerCase() === savedUsername.toLowerCase()
    ) {
      setAvailability("idle");
      return;
    }
    let active = true;
    setAvailability("checking");
    const timer = setTimeout(() => {
      checkUsernameAvailable(trimmedUsername)
        .then((available) => {
          if (active) setAvailability(available ? "available" : "taken");
        })
        .catch((err) => {
          if (!active) return;
          // Badly formed (422): show the server's rule; other errors: no hint
          const message = getApiFieldError(err, "username");
          setAvailability("idle");
          if (message) setUsernameError(message);
        });
    }, 500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [profile, localUsernameError, trimmedUsername, savedUsername]);
  const usernameTaken = availability === "taken";

  const canSave =
    !!profile && !localUsernameError && !usernameTaken && !needsConsent && !saving;

  const handlePhoto = async (uri: string) => {
    setPickerVisible(false);
    setPhotoBusy(true);
    try {
      const url = await uploadAccountAvatar(
        uri,
        accountName || displayName || trimmedUsername,
      );
      dispatch(setUserDetails({ profile_image_url: url }));
      showBanner(t("fanPhotoUpdated"), "", "success");
    } catch (err) {
      const e = err as { data?: { message?: string }; message?: string } | null;
      showBanner(
        t("fanPhotoFailed"),
        getApiFieldError(err, "avatar") ||
          e?.data?.message ||
          e?.message ||
          t("somethingWentWrong"),
        "error",
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    if (localUsernameError) {
      showUsernameError(localUsernameError);
      return;
    }
    if (usernameTaken) {
      showUsernameError(t("fanUsernameTaken"));
      return;
    }
    if (needsConsent) {
      setFormError(t("fanConsentRequired"));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFormError(null);
    setUsernameError(null);
    try {
      const saved = await updateMyFanProfile({
        username: trimmedUsername,
        // Empty is a 422 on the server: leave it out to keep the current name
        ...(displayName.trim() ? { display_name: displayName.trim() } : {}),
        bio: bio.trim(),
        is_public: isPublic,
        ...(isPublic ? { privacy_consent: true } : {}),
      });
      setProfile(saved);
      if (isPublic && userId != null) {
        LocalStorageService.setItem(consentKey, "1").catch(() => undefined);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showBanner(
        isPublic ? t("fanSavedPublic") : t("fanSavedPrivate"),
        "",
        "success",
      );
      if (router.canGoBack()) router.back();
      else router.replace("/(main)/fanProfile" as any);
    } catch (err) {
      const fieldUser = getApiFieldError(err, "username");
      const other =
        getApiFieldError(err, "display_name") ||
        getApiFieldError(err, "bio") ||
        getApiFieldError(err, "privacy_consent");
      const e = err as { data?: { message?: string }; message?: string } | null;
      showUsernameError(fieldUser);
      if (!fieldUser) {
        setFormError(
          other || e?.data?.message || e?.message || t("somethingWentWrong"),
        );
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isSetup ? t("fanSetUpPublic") : t("fanEditProfile");

  if (!profile) {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        {loadError ? (
          <ClassStateView
            icon="cloud-offline-outline"
            title={t("fanLoadError")}
            actionLabel={t("retry")}
            actionIcon="refresh"
            onAction={() => void load()}
          />
        ) : (
          <ClassStateView loading message={t("loading")} />
        )}
      </View>
    );
  }

  const previewName = displayName.trim() || trimmedUsername;
  // Tick = the server already holds this username for this member
  const usernameConfirmed =
    !!trimmedUsername &&
    !localUsernameError &&
    !usernameError &&
    (availability === "available" ||
      trimmedUsername.toLowerCase() === profile.username.toLowerCase());
  const shownUsernameError =
    usernameError ||
    (trimmedUsername ? localUsernameError : null) ||
    (usernameTaken ? t("fanUsernameTaken") : null);
  const reelsCount = profile.reels_count ?? previewReels.length;
  const saveLabel = isSetup
    ? t("fanCreatePublic")
    : isPublic
      ? t("fanSavePublic")
      : t("fanSave");

  return (
    <View style={styles.container}>
      <StackHeader title={title} />
      <KeyboardAwareScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        bottomOffset={moderateHeightScale(24)}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.intro}>{t("fanSetupSub")}</Text>

        {/* ── Photo (client sample: camera badge on the photo) ── */}
        <View style={styles.photoBlock}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setPickerVisible(true)}
            disabled={photoBusy}
            accessibilityRole="button"
            accessibilityLabel={accountPhoto ? t("fanChangePhotoTitle") : t("fanAddPhoto")}
          >
            {accountPhoto ? (
              <FanAvatar
                uri={accountPhoto}
                name={previewName || "?"}
                size={moderateWidthScale(112)}
                ring
              />
            ) : (
              <View style={styles.photoEmpty}>
                <MaterialCommunityIcons
                  name="account"
                  size={iconScale(72)}
                  color={theme.white}
                />
              </View>
            )}
            {photoBusy ? (
              <View style={styles.photoBusy}>
                <ActivityIndicator color={theme.white} />
              </View>
            ) : null}
            <View style={styles.cameraBadge} pointerEvents="none">
              <MaterialCommunityIcons
                name="camera"
                size={iconScale(18)}
                color={theme.white}
              />
            </View>
          </TouchableOpacity>
          <Text style={styles.photoLabel}>
            {accountPhoto ? t("fanChangePhotoTitle") : t("fanAddPhoto")}
          </Text>
          <Text style={styles.photoNote}>{t("fanPhotoNote")}</Text>
        </View>

        {/* ── Fields ── */}
        <View onLayout={(e) => (usernameYRef.current = e.nativeEvent.layout.y)}>
          <FieldRow
            icon="at"
            label={t("fanUsername")}
            value={username}
            onChangeText={(text) => {
              // "@" is not part of the username (the placeholder shows one)
              setUsername(text.replace(/\s/g, "").replace(/^@+/, ""));
              setUsernameError(null);
            }}
            placeholder={t("fanUsernamePh")}
            maxLength={FAN_USERNAME_MAX}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
            right={
              availability === "checking" ? (
                <ActivityIndicator size="small" color={theme.lightGreen5} />
              ) : usernameConfirmed ? (
                <MaterialCommunityIcons
                  name="check"
                  size={iconScale(22)}
                  color={theme.successGreen}
                />
              ) : null
            }
            error={!!shownUsernameError}
            styles={styles}
            theme={theme}
          />
          {shownUsernameError ? (
            <Text style={styles.fieldError}>{shownUsernameError}</Text>
          ) : null}
        </View>
        <FieldRow
          icon="account-outline"
          label={t("fanDisplayName")}
          value={displayName}
          onChangeText={setDisplayName}
          placeholder={t("fanDisplayNamePh")}
          maxLength={FAN_DISPLAY_NAME_MAX}
          styles={styles}
          theme={theme}
        />
        <FieldRow
          icon="pencil-outline"
          label={t("fanBio")}
          value={bio}
          onChangeText={setBio}
          placeholder={t("fanBioPh")}
          maxLength={FAN_BIO_MAX}
          multiline
          counter={`${bio.length} / ${FAN_BIO_MAX}`}
          styles={styles}
          theme={theme}
        />

        {/* ── Preview ── */}
        <Text style={styles.sectionTitle}>{t("fanProfilePreview")}</Text>
        <View style={styles.preview}>
          <View style={styles.previewTop}>
            {accountPhoto ? (
              <FanAvatar
                uri={accountPhoto}
                name={previewName || "?"}
                size={moderateWidthScale(44)}
              />
            ) : (
              <View style={styles.previewEmptyAvatar}>
                <MaterialCommunityIcons
                  name="account"
                  size={iconScale(28)}
                  color={theme.white}
                />
              </View>
            )}
            <View style={styles.previewNameCol}>
              <Text style={styles.previewUser} numberOfLines={1}>
                {trimmedUsername ? `@${trimmedUsername}` : t("fanUsername")}
              </Text>
              <Text style={styles.previewName} numberOfLines={1}>
                {displayName.trim() || t("fanReelsCount", { count: reelsCount })}
              </Text>
            </View>
            {[
              { v: reelsCount, l: t("fanStatReels") },
              { v: profile.followers_count, l: t("fanStatFollowers") },
              { v: profile.following_count, l: t("fanStatFollowing") },
            ].map((stat, i) => (
              <React.Fragment key={stat.l}>
                {i > 0 ? <View style={styles.previewDivider} /> : null}
                <View style={styles.previewStat}>
                  <Text style={styles.previewStatValue}>{formatCount(stat.v)}</Text>
                  <Text
                    style={styles.previewStatLabel}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {stat.l}
                  </Text>
                </View>
              </React.Fragment>
            ))}
          </View>
          <FanRankBadge rank={profile.rank} small style={styles.previewBadge} />
          {previewReels.length > 0 ? (
            <View style={styles.previewReels}>
              {previewReels.map((reel) => (
                <ReelGridTile key={reel.id} reel={reel} width={previewTile} aspectRatio={1} />
              ))}
            </View>
          ) : null}
        </View>

        {/* ── Public + consent (client note: a clear opt-in before going public) ── */}
        <View style={styles.field}>
          <ToggleRow
            title={t("fanPublicToggle")}
            subtitle={isPublic ? t("fanPublicOnText") : t("fanPublicOffText")}
            value={isPublic}
            onValueChange={(value) => {
              setIsPublic(value);
              setFormError(null);
            }}
          />
        </View>
        {isPublic ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              setConsent((v) => !v);
              setFormError(null);
            }}
            style={styles.consent}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
          >
            <View style={[styles.checkbox, consent && styles.checkboxOn]}>
              {consent ? (
                <MaterialCommunityIcons
                  name="check"
                  size={iconScale(16)}
                  color={theme.white}
                />
              ) : null}
            </View>
            <Text style={styles.consentText}>{t("fanConsentText")}</Text>
          </TouchableOpacity>
        ) : null}

        {formError ? (
          <InfoNote
            tone="error"
            icon="error-outline"
            text={formError}
            style={styles.field}
          />
        ) : null}

        <View style={styles.save}>
          <GreenActionButton
            label={saveLabel}
            loading={saving}
            disabled={!canSave && !saving}
            onPress={() => void handleSave()}
          />
        </View>
        {needsConsent ? (
          <Text style={styles.saveHint}>{t("fanConsentHint")}</Text>
        ) : null}
      </KeyboardAwareScrollView>

      <ImagePickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onImageSelected={(uri) => void handlePhoto(uri)}
        enableEditor
        cropShape="circle"
      />
    </View>
  );
}

/** Sample field row: icon tile, label, then the input (whole row focuses it). */
function FieldRow({
  icon,
  label,
  value,
  onChangeText,
  placeholder,
  maxLength,
  multiline,
  counter,
  right,
  error,
  autoCapitalize,
  autoCorrect,
  textContentType,
  styles,
  theme,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  maxLength: number;
  multiline?: boolean;
  counter?: string;
  right?: React.ReactNode;
  error?: boolean;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  autoCorrect?: boolean;
  textContentType?: TextInputProps["textContentType"];
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const inputRef = useRef<TextInput>(null);
  return (
    <TouchableWithoutFeedback
      accessible={false}
      focusable={false}
      onPress={() => inputRef.current?.focus()}
    >
      <View style={[styles.fieldRow, error && styles.fieldRowError]}>
        <View style={styles.fieldIcon}>
          <MaterialCommunityIcons name={icon} size={iconScale(20)} color={theme.darkGreen} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.fieldLabel}>{label}</Text>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={theme.textMuted}
            maxLength={maxLength}
            multiline={multiline}
            autoCapitalize={autoCapitalize}
            autoCorrect={autoCorrect}
            textContentType={textContentType}
            accessibilityLabel={label}
            style={[styles.fieldInput, multiline && styles.fieldInputMulti]}
          />
          {counter ? <Text style={styles.fieldCounter}>{counter}</Text> : null}
        </View>
        {right}
      </View>
    </TouchableWithoutFeedback>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: SIDE,
      paddingTop: moderateHeightScale(14),
    },
    flex: { flex: 1 },
    intro: {
      textAlign: "center",
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      paddingHorizontal: moderateWidthScale(12),
    },
    // ── Photo
    photoBlock: {
      marginTop: moderateHeightScale(16),
      alignItems: "center",
      gap: moderateHeightScale(8),
    },
    photoEmpty: {
      width: moderateWidthScale(112),
      height: moderateWidthScale(112),
      borderRadius: moderateWidthScale(56),
      backgroundColor: theme.lightGreen2,
      borderWidth: 3,
      borderColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    photoBusy: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.4)",
      alignItems: "center",
      justifyContent: "center",
    },
    cameraBadge: {
      position: "absolute",
      right: -moderateWidthScale(2),
      bottom: moderateWidthScale(2),
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      backgroundColor: theme.darkGreen,
      borderWidth: 2,
      borderColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    photoLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    photoNote: {
      marginTop: -moderateHeightScale(4),
      textAlign: "center",
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      paddingHorizontal: moderateWidthScale(24),
    },
    // ── Field rows
    fieldRow: {
      marginTop: moderateHeightScale(12),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    fieldRowError: {
      borderColor: theme.red,
    },
    fieldIcon: {
      alignSelf: "flex-start",
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.mintTint,
      alignItems: "center",
      justifyContent: "center",
    },
    fieldLabel: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    fieldInput: {
      marginTop: moderateHeightScale(2),
      paddingVertical: moderateHeightScale(4),
      paddingHorizontal: 0,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    fieldInputMulti: {
      minHeight: moderateHeightScale(56),
      textAlignVertical: "top",
    },
    fieldCounter: {
      alignSelf: "flex-end",
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      fontVariant: ["tabular-nums"],
    },
    fieldError: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.red,
    },
    field: {
      marginTop: moderateHeightScale(16),
    },
    consent: {
      marginTop: moderateHeightScale(12),
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      backgroundColor: theme.tileGoldCream,
    },
    checkbox: {
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(6),
      borderWidth: 2,
      borderColor: theme.buttonBack,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
    },
    checkboxOn: {
      backgroundColor: theme.buttonBack,
    },
    consentText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.5,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    // ── Preview
    sectionTitle: {
      marginTop: moderateHeightScale(20),
      marginBottom: moderateHeightScale(8),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    preview: {
      // inner width = screen − PREVIEW_SIDE × 2, matching the tile maths
      paddingHorizontal: PREVIEW_SIDE - SIDE,
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      gap: moderateHeightScale(10),
    },
    previewTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    previewNameCol: {
      flex: 1,
      minWidth: moderateWidthScale(80),
    },
    previewEmptyAvatar: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      borderRadius: moderateWidthScale(22),
      backgroundColor: theme.lightGreen2,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    previewUser: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    previewName: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    previewBadge: {
      alignSelf: "flex-start",
    },
    previewDivider: {
      width: 1,
      height: moderateHeightScale(26),
      backgroundColor: theme.borderNormal,
    },
    previewStat: {
      flexShrink: 1,
      maxWidth: moderateWidthScale(64),
      alignItems: "center",
    },
    previewStatValue: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    previewStatLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    previewReels: {
      flexDirection: "row",
      gap: PREVIEW_GAP,
    },
    save: {
      marginTop: moderateHeightScale(22),
    },
    saveHint: {
      marginTop: moderateHeightScale(8),
      textAlign: "center",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });
