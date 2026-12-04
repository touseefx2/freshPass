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
  TouchableOpacity,
  View,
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
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import {
  FlowTextField,
  ToggleRow,
} from "@/src/components/reelFlow/detailsFields";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import ImagePickerModal from "@/src/components/imagePickerModal";
import { FanRankBadge, formatCount } from "@/src/components/ambassador/parts";
import {
  FanAvatar,
  ReelGridTile,
  useGridTileWidth,
} from "@/src/components/ambassador/fanParts";
import {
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
  const canSave = !!profile && !localUsernameError && !needsConsent && !saving;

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
        {/* ── Photo ── */}
        <View style={styles.photoBlock}>
          <View>
            <FanAvatar
              uri={accountPhoto}
              name={previewName || "?"}
              size={moderateWidthScale(96)}
              ring
            />
            {photoBusy ? (
              <View style={styles.photoBusy}>
                <ActivityIndicator color={theme.white} />
              </View>
            ) : null}
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setPickerVisible(true)}
            disabled={photoBusy}
            style={styles.photoButton}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons
              name="camera-outline"
              size={iconScale(18)}
              color={theme.darkGreen}
            />
            <Text style={styles.photoButtonText}>{t("fanChangePhoto")}</Text>
          </TouchableOpacity>
          <Text style={styles.photoNote}>{t("fanPhotoNote")}</Text>
        </View>

        {/* ── Fields ── */}
        <View onLayout={(e) => (usernameYRef.current = e.nativeEvent.layout.y)}>
          <FlowTextField
            label={t("fanUsername")}
            required
            prefix="@"
            maxCount={FAN_USERNAME_MAX}
            value={username}
            onChangeText={(text) => {
              setUsername(text.replace(/\s/g, ""));
              setUsernameError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
            helper={t("fanUsernameHelper", {
              min: FAN_USERNAME_MIN,
              max: FAN_USERNAME_MAX,
            })}
            error={usernameError}
            containerStyle={styles.field}
          />
        </View>
        <FlowTextField
          label={t("fanDisplayName")}
          maxCount={FAN_DISPLAY_NAME_MAX}
          value={displayName}
          onChangeText={setDisplayName}
          containerStyle={styles.field}
        />
        <FlowTextField
          label={t("fanBio")}
          maxCount={FAN_BIO_MAX}
          multiline
          value={bio}
          onChangeText={setBio}
          placeholder={t("fanBioPlaceholder")}
          containerStyle={styles.field}
        />

        {/* ── Public + consent ── */}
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

        {/* ── Preview ── */}
        <Text style={styles.sectionTitle}>{t("fanPreview")}</Text>
        <FlowCard style={styles.preview}>
          <View style={styles.previewTop}>
            <FanAvatar
              uri={accountPhoto}
              name={previewName || "?"}
              size={moderateWidthScale(56)}
              ring
            />
            <View style={styles.flex}>
              <Text style={styles.previewName} numberOfLines={1}>
                {previewName || "—"}
              </Text>
              {trimmedUsername ? (
                <Text style={styles.previewUser} numberOfLines={1}>
                  @{trimmedUsername}
                </Text>
              ) : null}
              <FanRankBadge
                rank={profile.rank}
                small
                style={styles.previewBadge}
              />
            </View>
            <View
              style={[styles.visibility, isPublic ? styles.visibilityOn : null]}
            >
              <MaterialCommunityIcons
                name={isPublic ? "earth" : "lock-outline"}
                size={iconScale(12)}
                color={isPublic ? theme.successGreen : theme.lightGreen}
              />
              <Text
                style={[
                  styles.visibilityText,
                  isPublic && { color: theme.successGreen },
                ]}
              >
                {isPublic ? t("fanPublic") : t("fanPrivate")}
              </Text>
            </View>
          </View>
          {bio.trim() ? (
            <Text style={styles.previewBio}>{bio.trim()}</Text>
          ) : null}
          <View style={styles.previewStats}>
            {[
              {
                v: profile.reels_count ?? previewReels.length,
                l: t("fanStatReels"),
              },
              { v: profile.followers_count, l: t("fanStatFollowers") },
              { v: profile.following_count, l: t("fanStatFollowing") },
            ].map((s) => (
              <View key={s.l} style={styles.previewStat}>
                <Text style={styles.previewStatValue}>{formatCount(s.v)}</Text>
                <Text style={styles.previewStatLabel}>{s.l}</Text>
              </View>
            ))}
          </View>
          {previewReels.length > 0 ? (
            <View style={styles.previewReels}>
              {previewReels.map((reel) => (
                <ReelGridTile key={reel.id} reel={reel} width={previewTile} />
              ))}
            </View>
          ) : null}
        </FlowCard>

        {formError ? (
          <InfoNote
            tone="error"
            icon="error-outline"
            text={formError}
            style={styles.field}
          />
        ) : null}

        <FlowButton
          label={isSetup ? t("fanSaveAndPublish") : t("fanSave")}
          icon="check"
          loading={saving}
          disabled={!canSave}
          onPress={() => void handleSave()}
          style={styles.save}
        />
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

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: SIDE,
      paddingTop: moderateHeightScale(18),
    },
    flex: { flex: 1 },
    photoBlock: {
      alignItems: "center",
      gap: moderateHeightScale(10),
    },
    photoBusy: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.4)",
      alignItems: "center",
      justifyContent: "center",
    },
    photoButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: moderateHeightScale(40),
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.darkGreen,
      backgroundColor: theme.white,
    },
    photoButtonText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    photoNote: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
    field: {
      marginTop: moderateHeightScale(18),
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
    sectionTitle: {
      marginTop: moderateHeightScale(24),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    preview: {
      // inner width = screen − PREVIEW_SIDE × 2, matching the tile maths
      paddingHorizontal: PREVIEW_SIDE - SIDE,
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(12),
    },
    previewTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    previewName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    previewUser: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    previewBadge: {
      marginTop: moderateHeightScale(4),
    },
    visibility: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      borderRadius: 999,
      backgroundColor: theme.lightGreen07,
    },
    visibilityOn: {
      backgroundColor: theme.mintTint,
    },
    visibilityText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.lightGreen,
    },
    previewBio: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    previewStats: {
      flexDirection: "row",
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.surfaceRaised,
      borderWidth: 1,
      borderColor: theme.borderNormal,
      paddingVertical: moderateHeightScale(8),
    },
    previewStat: {
      flex: 1,
      alignItems: "center",
    },
    previewStatValue: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    previewStatLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    previewReels: {
      flexDirection: "row",
      gap: PREVIEW_GAP,
    },
    save: {
      marginTop: moderateHeightScale(24),
    },
    saveHint: {
      marginTop: moderateHeightScale(8),
      textAlign: "center",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });
