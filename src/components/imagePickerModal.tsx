import React, { useMemo, useCallback, useState } from "react";
import Logger from "@/src/services/logger";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import {
  MaterialIcons,
  Ionicons,
  MaterialCommunityIcons,
} from "@expo/vector-icons";
import { useTheme } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
  iconScale,
} from "@/src/theme/dimensions";
import ModalizeBottomSheet, {
  SHEET_ROW_PRESS_RETENTION,
} from "@/src/components/modalizeBottomSheet";
import * as ImagePicker from "expo-image-picker";
import { launchImageLibraryAsync, launchCameraAsync } from "@/src/utils/mediaPicker";
import { takeSelfie } from "@/src/components/selfieCamera";
import {
  handleMediaLibraryPermission,
  handleCameraPermission,
} from "@/src/services/mediaPermissionService";
import { PersonScissorsIcon } from "@/assets/icons";
import PhotoEditorModal, { usePhotoEditorQueue } from "@/src/components/PhotoEditorModal";

const iosCompatiblePickerOptions =
  Platform.OS === "ios"
    ? {
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      }
    : {};

interface ImagePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onImageSelected: (uri: string) => void;
  /** When allowsMultipleSelection is true, can use this to receive all selected URIs at once */
  onImagesSelected?: (uris: string[]) => void;
  allowsMultipleSelection?: boolean;
  quality?: number;
  /** When true, shows "From try-on image" option that calls onFromTryOnPress */
  showTryOnOption?: boolean;
  onFromTryOnPress?: () => void;
  /** When false, hides the camera option. Defaults to true. */
  showCameraOption?: boolean;
  /** When "social", label/icon show "Select from social media" (e.g. for business role); default "tryon" */
  attachmentOptionMode?: "tryon" | "social";
  /** Sheet title; defaults to "Select photo" */
  title?: string;
  /** Own gallery handling (e.g. photos + videos) instead of the built-in picker */
  onGalleryPress?: () => void;
  /** Own camera handling instead of the built-in photo capture */
  onCameraPress?: () => void;
  cameraLabel?: string;
  cameraIcon?: React.ComponentProps<typeof MaterialIcons>["name"];
  /** Open the photo editor after picking. Defaults to false. */
  enableEditor?: boolean;
  /** "circle" for profile photos, "square" for portfolio. Default "square". Only used when enableEditor is true. */
  cropShape?: "circle" | "square";
  /**
   * Take Photo opens our selfie camera (front, photo stays as previewed)
   * instead of the system camera. Defaults to true for circle (profile) pickers.
   */
  mirrorSelfie?: boolean;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    optionItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: moderateHeightScale(16),
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    optionIcon: {
      marginRight: moderateWidthScale(16),
    },
    optionText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      flex: 1,
    },
  });

export default function ImagePickerModal({
  visible,
  onClose,
  onImageSelected,
  onImagesSelected,
  allowsMultipleSelection = false,
  quality = 0.8,
  showTryOnOption = false,
  onFromTryOnPress,
  showCameraOption = true,
  attachmentOptionMode = "tryon",
  title,
  onGalleryPress,
  onCameraPress,
  cameraLabel,
  cameraIcon = "camera-alt",
  enableEditor = false,
  cropShape = "square",
  mirrorSelfie,
}: ImagePickerModalProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);

  // Selfie pickers (profile photo, try-on) use our selfie camera; never
  // portfolio/products — those stay on the system camera (back lens, no mirror).
  const isSelfiePicker = mirrorSelfie ?? cropShape === "circle";

  // Photo editor state for single-image editing
  const [editorUri, setEditorUri] = useState("");
  const [editorDims, setEditorDims] = useState<{ width?: number; height?: number }>({});
  const [editorVisible, setEditorVisible] = useState(false);

  // Multi-image editor queue
  const photoQueue = usePhotoEditorQueue();

  const openEditor = useCallback((uri: string, width?: number, height?: number) => {
    setEditorUri(uri);
    setEditorDims(width && height ? { width, height } : {});
    setEditorVisible(true);
  }, []);

  const handleEditorDone = useCallback(
    (croppedUri: string) => {
      setEditorVisible(false);
      setEditorUri("");
      setEditorDims({});
      onImageSelected(croppedUri);
    },
    [onImageSelected],
  );

  const handleEditorCancel = useCallback(() => {
    setEditorVisible(false);
    setEditorUri("");
    setEditorDims({});
  }, []);

  const handleSelectFromGallery = useCallback(async () => {
    onClose();
    if (onGalleryPress) {
      onGalleryPress();
      return;
    }
    const hasPermission = await handleMediaLibraryPermission();
    if (!hasPermission) {
      return;
    }

    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection,
        quality,
        allowsEditing: false,
        ...iosCompatiblePickerOptions,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uris = result.assets.map((a) => a.uri).filter(Boolean);
        if (allowsMultipleSelection && uris.length > 0 && onImagesSelected) {
          if (enableEditor) {
            const items = result.assets
              .filter((a) => a.uri)
              .map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
            const edited = await photoQueue.startEditing(items);
            onImagesSelected(edited);
          } else {
            onImagesSelected(uris);
          }
        } else if (uris[0]) {
          if (enableEditor) {
            const firstAsset = result.assets.find((a) => a.uri)!;
            openEditor(firstAsset.uri, firstAsset.width, firstAsset.height);
          } else {
            onImageSelected(uris[0]);
          }
        }
      }
    } catch (error) {
      Logger.error("Error selecting image from gallery:", error);
      Alert.alert(t("error"), t("failedToSelectImageFromGallery"));
    }
  }, [
    onClose,
    onGalleryPress,
    onImageSelected,
    onImagesSelected,
    allowsMultipleSelection,
    quality,
    enableEditor,
    openEditor,
    photoQueue,
    t,
  ]);

  const handleTakePhoto = useCallback(async () => {
    onClose();
    if (onCameraPress) {
      onCameraPress();
      return;
    }
    if (isSelfiePicker) {
      const selfie = await takeSelfie();
      if (!selfie) return;
      if (enableEditor) {
        openEditor(selfie.uri, selfie.width, selfie.height);
      } else {
        onImageSelected(selfie.uri);
      }
      return;
    }

    const hasPermission = await handleCameraPermission();
    if (!hasPermission) {
      return;
    }

    try {
      const result = await launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality,
        allowsEditing: false,
        ...iosCompatiblePickerOptions,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        if (enableEditor) {
          openEditor(asset.uri, asset.width, asset.height);
        } else {
          onImageSelected(asset.uri);
        }
      }
    } catch (error) {
      Logger.error("Error taking photo:", error);
      Alert.alert(t("error"), t("failedToTakePhoto"));
    }
  }, [onCameraPress, onClose, onImageSelected, quality, enableEditor, openEditor, isSelfiePicker]);

  return (
    <>
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={title ?? t("selectPhoto")}
    >
      <TouchableOpacity
        style={styles.optionItem}
        onPress={handleSelectFromGallery}
        pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
        activeOpacity={0.7}
      >
        <MaterialIcons
          name="photo-library"
          size={iconScale(24)}
          color={theme.darkGreen}
          style={styles.optionIcon}
        />
        <Text style={styles.optionText}>{t("fromGallery")}</Text>
      </TouchableOpacity>

      {showCameraOption ? (
        <TouchableOpacity
          style={styles.optionItem}
          onPress={handleTakePhoto}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          activeOpacity={0.7}
        >
          <MaterialIcons
            name={cameraIcon}
            size={iconScale(24)}
            color={theme.darkGreen}
            style={styles.optionIcon}
          />
          <Text style={styles.optionText}>
            {cameraLabel ?? t("fromCamera")}
          </Text>
        </TouchableOpacity>
      ) : null}

      {showTryOnOption && onFromTryOnPress ? (
        <TouchableOpacity
          style={styles.optionItem}
          onPress={() => {
            onClose();
            onFromTryOnPress();
          }}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          activeOpacity={0.7}
        >
          <View style={styles.optionIcon}>
            {attachmentOptionMode === "social" ? (
              <MaterialCommunityIcons
                name="multimedia"
                size={iconScale(24)}
                color={theme.darkGreen}
              />
            ) : (
              <PersonScissorsIcon
                width={moderateWidthScale(24)}
                height={moderateWidthScale(24)}
                color1={theme.darkGreen}
                color2={theme.darkGreen}
                color3={theme.darkGreen}
              />
            )}
          </View>
          <Text style={styles.optionText}>
            {attachmentOptionMode === "social"
              ? t("fromSocialMedia")
              : t("fromTryOnImage")}
          </Text>
        </TouchableOpacity>
      ) : null}
    </ModalizeBottomSheet>

    {enableEditor ? (
      <>
        <PhotoEditorModal
          visible={editorVisible}
          imageUri={editorUri}
          imageWidth={editorDims.width}
          imageHeight={editorDims.height}
          onDone={handleEditorDone}
          onCancel={handleEditorCancel}
          cropShape={cropShape}
        />
        <PhotoEditorModal
          visible={photoQueue.isEditing}
          imageUri={photoQueue.currentUri}
          imageWidth={photoQueue.currentWidth}
          imageHeight={photoQueue.currentHeight}
          onDone={photoQueue.handleDone}
          onCancel={photoQueue.handleCancel}
          cropShape={cropShape}
        />
      </>
    ) : null}
    </>
  );
}
