import React, { useEffect, useMemo, useState } from "react";
import { Modal, StyleSheet, View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateWidthScale,
  moderateHeightScale,
  widthScale,
} from "@/src/theme/dimensions";
import Button from "@/src/components/button";
import { ApiService } from "@/src/services/api";
import { userEndpoints } from "@/src/services/endpoints";
import { useRouter } from "expo-router";
import { setRole } from "@/src/state/slices/generalSlice";
import { MAIN_ROUTES } from "@/src/constant/routes";

interface OnboardingModalProps {
  visible: boolean;
  onContinue: () => void;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    modalOverlay: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
    },
    modalBackdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: theme.black,
      opacity: 0.5,
    },
    modalContainer: {
      backgroundColor: theme.background,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(24),
      width: widthScale(320),
      alignItems: "center",
    },
    title: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.text,
      textAlign: "center",
      marginBottom: moderateHeightScale(12),
    },
    message: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      textAlign: "center",
      marginBottom: moderateHeightScale(24),
    },
    buttonContainer: {
      width: "100%",
    },
    buttonSpacer: {
      height: moderateHeightScale(12),
    },
  });

export default function OnboardingModal({
  visible,
  onContinue,
}: OnboardingModalProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors as Theme), [colors]);

  const router = useRouter();
  const dispatch = useAppDispatch();
  // Account also has the Customer role (e.g. a customer who logged in on the
  // business side by mistake). A brand-new business email never has it.
  const [hasCustomerRole, setHasCustomerRole] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    ApiService.get<{
      success: boolean;
      data?: { roles?: { name?: string }[] };
    }>(userEndpoints.details)
      .then((response) => {
        if (!active) return;
        const roles = Array.isArray(response?.data?.roles)
          ? response.data.roles
          : [];
        setHasCustomerRole(
          roles.some((r) => String(r?.name ?? "").toLowerCase() === "customer"),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible]);

  const handleLogout = async () => {
    await ApiService.logout();
  };

  // Customer mode needs finished onboarding on the server, so sign out and
  // open the customer sign-in instead (login on the customer side = customer mode).
  const handleContinueAsCustomer = async () => {
    await ApiService.logout();
    dispatch(setRole("customer"));
    // Straight to the email sign-in; back still lands on the customer options
    router.push(`/${MAIN_ROUTES.SOCIAL_LOGIN}`);
    router.push(`/${MAIN_ROUTES.LOGIN}`);
  };

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalBackdrop} />
        <View style={styles.modalContainer}>
          <Text style={styles.title}>{t("completeYourOnboarding")}</Text>
          <Text style={styles.message}>{t("completeOnboardingMessage")}</Text>
          <View style={styles.buttonContainer}>
            <Button title={t("continue")} onPress={onContinue} />
            {hasCustomerRole && (
              <>
                <View style={styles.buttonSpacer} />
                <Button
                  title={t("continueAsCustomer")}
                  onPress={handleContinueAsCustomer}
                  backgroundColor={(colors as Theme).lightBeige}
                  textColor={(colors as Theme).darkGreen}
                />
              </>
            )}
            <View style={styles.buttonSpacer} />
            <Button
              title={t("logout")}
              onPress={handleLogout}
              backgroundColor={(colors as Theme).lightBeige}
              textColor={(colors as Theme).darkGreen}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
