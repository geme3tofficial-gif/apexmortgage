"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  MAX_PROFILE_IMAGE_SIZE_BYTES,
  PROFILE_IMAGE_CONTENT_TYPES,
} from "@/lib/profile-image";
import { supportedCurrencies } from "@/lib/currencies";

type AuthMode = "login" | "register" | "user-id";

type RegistrationField =
  | "firstName"
  | "lastName"
  | "email"
  | "countryCode"
  | "phoneNumber"
  | "dob"
  | "gender"
  | "country"
  | "state"
  | "city"
  | "address"
  | "zipCode"
  | "accountType"
  | "accountCurrency"
  | "securityQuestion1"
  | "securityAnswer1"
  | "securityQuestion2"
  | "securityAnswer2"
  | "transactionPin";

type RegistrationDetails = Record<RegistrationField, string>;

const TOTAL_STEPS = 5;

const stepCopy: Record<number, { title: string; description: string }> = {
  1: {
    title: "Enter your personal details",
    description: "Add your contact details to get started.",
  },
  2: {
    title: "Where do you live?",
    description: "Tell us your residential address.",
  },
  3: {
    title: "Set up your account",
    description: "Choose your account preferences.",
  },
  4: {
    title: "Set up your security questions",
    description: "Choose two questions and answers for future account reviews.",
  },
  5: {
    title: "Create a password",
    description: "Choose a unique password for your Surecrest Bank account.",
  },
};

const emptyRegistrationDetails: RegistrationDetails = {
  firstName: "",
  lastName: "",
  email: "",
  countryCode: "+1",
  phoneNumber: "",
  dob: "",
  gender: "",
  country: "",
  state: "",
  city: "",
  address: "",
  zipCode: "",
  accountType: "",
  accountCurrency: "",
  securityQuestion1: "",
  securityAnswer1: "",
  securityQuestion2: "",
  securityAnswer2: "",
  transactionPin: "",
};

// Extend these lists as needed.
const countries = [
  "Canada",
  "United States",
  "United Kingdom",
  "Germany",
  "France",
  "Spain",
  "Italy",
  "Netherlands",
  "Ireland",
  "South Africa",
  "Nigeria",
  "Ghana",
  "Kenya",
  "South Korea",
  "Japan",
  "China",
  "India",
  "Australia",
  "United Arab Emirates",
  "Other",
];

const dialCodes = [
  { value: "+1", label: "+1 (US / Canada)" },
  { value: "+44", label: "+44 (UK)" },
  { value: "+49", label: "+49 (Germany)" },
  { value: "+33", label: "+33 (France)" },
  { value: "+34", label: "+34 (Spain)" },
  { value: "+39", label: "+39 (Italy)" },
  { value: "+31", label: "+31 (Netherlands)" },
  { value: "+353", label: "+353 (Ireland)" },
  { value: "+27", label: "+27 (South Africa)" },
  { value: "+234", label: "+234 (Nigeria)" },
  { value: "+233", label: "+233 (Ghana)" },
  { value: "+254", label: "+254 (Kenya)" },
  { value: "+82", label: "+82 (South Korea)" },
  { value: "+81", label: "+81 (Japan)" },
  { value: "+86", label: "+86 (China)" },
  { value: "+91", label: "+91 (India)" },
  { value: "+61", label: "+61 (Australia)" },
  { value: "+971", label: "+971 (UAE)" },
];

const accountTypes = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "current", label: "Current" },
];

const currencies = supportedCurrencies;

function latestAdultBirthDate() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 18);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export default function AuthForm({
  mode,
  submitLabel,
  initialMessage,
}: {
  mode: AuthMode;
  submitLabel?: string;
  initialMessage?: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState(initialMessage ?? "");
  const [loginError, setLoginError] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const [isLoginErrorVisible, setIsLoginErrorVisible] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [registerStep, setRegisterStep] = useState(1);
  const [registrationDetails, setRegistrationDetails] = useState(
    emptyRegistrationDetails,
  );
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [transactionPinConfirmation, setTransactionPinConfirmation] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [latestBirthDate, setLatestBirthDate] = useState<string | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!loginError) {
      return;
    }

    const fadeTimeout = window.setTimeout(
      () => setIsLoginErrorVisible(false),
      3700,
    );
    const dismissTimeout = window.setTimeout(() => setLoginError(null), 4000);

    return () => {
      window.clearTimeout(fadeTimeout);
      window.clearTimeout(dismissTimeout);
    };
  }, [loginError]);

  function showLoginError(errorMessage: string) {
    setLoginError((current) => ({
      id: (current?.id ?? 0) + 1,
      message: errorMessage,
    }));
    setIsLoginErrorVisible(true);
  }

  function updateRegistrationField(field: RegistrationField, value: string) {
    setRegistrationDetails((details) => ({ ...details, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (mode === "register" && registerStep < TOTAL_STEPS) {
      if (
        registerStep === 1 &&
        registrationDetails.dob > latestAdultBirthDate()
      ) {
        setMessage("You must be at least 18 years old to register.");
        return;
      }

      setMessage("");
      setRegisterStep((step) => step + 1);
      return;
    }

    if (mode === "register") {
      if (password !== passwordConfirmation) {
        setMessage("The passwords do not match. Please try again.");
        return;
      }
      if (registrationDetails.transactionPin !== transactionPinConfirmation) {
        setMessage("The transaction PINs do not match. Please try again.");
        return;
      }
      if (!/^\d{4,8}$/.test(registrationDetails.transactionPin)) {
        setMessage("Enter a numeric transaction PIN of 4 to 8 digits.");
        return;
      }
    }

    setIsSubmitting(true);
    setMessage("");
    setLoginError(null);
    setIsLoginErrorVisible(false);

    try {
      if (mode === "login") {
        const formData = new FormData(event.currentTarget);
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            loginId: formData.get("loginId"),
            password: formData.get("password"),
          }),
        });
        const result = (await response.json()) as {
          error?: string;
          requiresMfa?: boolean;
          requiresMfaSetup?: boolean;
          redirectTo?: string;
        };

        if (!response.ok) {
          showLoginError(result.error ?? "Sign-in failed. Please try again.");
          return;
        }

        if (result.requiresMfa) {
          router.replace("/mfa");
          return;
        }

        if (result.requiresMfaSetup) {
          router.replace("/mfa?setup=1");
          return;
        }

        router.replace(result.redirectTo ?? "/dashboard");
        return;
      }

      if (mode === "user-id") {
        const formData = new FormData(event.currentTarget);
        const response = await fetch("/api/auth/user-id-reminder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: formData.get("email") }),
        });
        const result = (await response.json()) as { error?: string; message?: string };

        if (!response.ok) {
          setMessage(result.error ?? "Could not send a User ID reminder.");
          return;
        }

        setMessage(
          result.message ??
            "If the email matches an account, we’ll send its User ID.",
        );
        return;
      }

      if (mode === "register") {
        const requestBody = new FormData();
        Object.entries(registrationDetails).forEach(([field, value]) => {
          requestBody.set(field, value);
        });
        requestBody.set("password", password);
        requestBody.set("transactionPinConfirmation", transactionPinConfirmation);
        requestBody.set("acceptTerms", String(acceptTerms));
        if (profileImage) requestBody.set("profileImage", profileImage);

        const response = await fetch("/api/auth/register", {
          method: "POST",
          body: requestBody,
        });
        const result = (await response.json()) as {
          authenticated?: boolean;
          error?: string;
          loginId?: string;
          message?: string;
          requiresMfaSetup?: boolean;
          profileImageWarning?: string;
        };

        if (!response.ok) {
          setMessage(result.error ?? "Could not create your account.");
          return;
        }

        if (result.requiresMfaSetup) {
          router.replace("/mfa?setup=1");
          return;
        }

        if (result.authenticated) {
          router.replace(
            result.profileImageWarning
              ? "/dashboard/settings?profileImage=failed"
              : "/dashboard",
          );
          return;
        }

        setMessage(
          result.message ?? "Check your email to confirm your account.",
        );
        return;
      }

    } catch {
      if (mode === "login") {
        showLoginError("The request could not be completed. Please try again.");
      } else {
        setMessage("The request could not be completed. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleBack() {
    setMessage("");
    setRegisterStep((step) => Math.max(1, step - 1));
  }

  const details = registrationDetails;
  const currentCopy = stepCopy[registerStep];

  return (
    <>
      <form
        className={`auth-form${mode === "register" ? " auth-form-register" : ""}`}
        onSubmit={handleSubmit}
      >
        {mode === "register" ? (
          <>
            <div aria-live="polite" className="register-stepper">
              <div className="register-step-meta">
                <span>
                  Step {registerStep} of {TOTAL_STEPS}
                </span>
                <div
                  aria-label={`Step ${registerStep} of ${TOTAL_STEPS}`}
                  aria-valuemax={TOTAL_STEPS}
                  aria-valuemin={1}
                  aria-valuenow={registerStep}
                  className="register-progress"
                  role="progressbar"
                >
                  <span
                    style={{ width: `${(registerStep / TOTAL_STEPS) * 100}%` }}
                  />
                </div>
              </div>
              <div className="register-step-heading">
                <h2>{currentCopy.title}</h2>
                <p>{currentCopy.description}</p>
              </div>
            </div>

            {registerStep === 1 && (
              <div className="register-fields-grid">
                <div className="field">
                  <label htmlFor="first-name">First name</label>
                  <input
                    autoComplete="given-name"
                    id="first-name"
                    name="firstName"
                    onChange={(e) =>
                      updateRegistrationField("firstName", e.target.value)
                    }
                    required
                    value={details.firstName}
                  />
                </div>
                <div className="field">
                  <label htmlFor="last-name">Last name</label>
                  <input
                    autoComplete="family-name"
                    id="last-name"
                    name="lastName"
                    onChange={(e) =>
                      updateRegistrationField("lastName", e.target.value)
                    }
                    required
                    value={details.lastName}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-email">Email address</label>
                  <input
                    autoComplete="email"
                    id="register-email"
                    name="email"
                    onChange={(e) =>
                      updateRegistrationField("email", e.target.value)
                    }
                    placeholder="name@example.com"
                    required
                    type="email"
                    value={details.email}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-dob">Date of birth</label>
                  <input
                    autoComplete="bday"
                    id="register-dob"
                    max={latestBirthDate}
                    name="dob"
                    onChange={(e) =>
                      updateRegistrationField("dob", e.target.value)
                    }
                    onFocus={() =>
                      setLatestBirthDate(latestAdultBirthDate())
                    }
                    required
                    type="date"
                    value={details.dob}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-gender">Gender</label>
                  <select
                    id="register-gender"
                    name="gender"
                    onChange={(e) =>
                      updateRegistrationField("gender", e.target.value)
                    }
                    required
                    value={details.gender}
                  >
                    <option value="">Select gender</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="register-country-code">Country code</label>
                  <select
                    id="register-country-code"
                    name="countryCode"
                    onChange={(e) =>
                      updateRegistrationField("countryCode", e.target.value)
                    }
                    required
                    value={details.countryCode}
                  >
                    {dialCodes.map((code) => (
                      <option key={code.value} value={code.value}>
                        {code.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="register-phone">Phone number</label>
                  <input
                    autoComplete="tel-national"
                    id="register-phone"
                    inputMode="tel"
                    name="phoneNumber"
                    onChange={(e) =>
                      updateRegistrationField("phoneNumber", e.target.value)
                    }
                    placeholder="Your phone number"
                    required
                    type="tel"
                    value={details.phoneNumber}
                  />
                </div>
                <div className="field register-profile-image">
                  <input
                    accept={PROFILE_IMAGE_CONTENT_TYPES.join(",")}
                    className="register-profile-image-input"
                    id="register-profile-image"
                    name="profileImage"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0] ?? null;
                      if (file && file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
                        setMessage("Choose an image smaller than 4 MB.");
                        event.currentTarget.value = "";
                        setProfileImage(null);
                        return;
                      }
                      setMessage("");
                      setProfileImage(file);
                    }}
                    type="file"
                  />
                  <label
                    className="register-profile-image-control"
                    htmlFor="register-profile-image"
                  >
                    <span
                      aria-hidden="true"
                      className="register-profile-image-icon"
                    >
                      <svg
                        fill="none"
                        height="30"
                        viewBox="0 0 24 24"
                        width="30"
                      >
                        <path
                          d="M6 2.75h7l5 5V21.25H6a1.25 1.25 0 0 1-1.25-1.25V4A1.25 1.25 0 0 1 6 2.75Z"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.6"
                        />
                        <path
                          d="M13 3v5h5M7.5 17.5l2.4-2.6 1.8 1.8 1.4-1.4 3.4 3.2H7.5Z"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.6"
                        />
                      </svg>
                    </span>
                    <span className="register-profile-image-copy">
                      <strong>
                        {profileImage?.name ?? "Upload a profile picture"}
                      </strong>
                      <small>
                        {profileImage
                          ? "Selected — ready to create your account"
                          : "Optional · JPEG, PNG, or WebP · up to 4 MB"}
                      </small>
                    </span>
                    <span className="register-profile-image-browse">
                      Choose file
                    </span>
                  </label>
                </div>
              </div>
            )}

            {registerStep === 2 && (
              <div className="register-fields-grid">
                <div className="field">
                  <label htmlFor="register-country">Country or region</label>
                  <select
                    autoComplete="country-name"
                    id="register-country"
                    name="country"
                    onChange={(e) =>
                      updateRegistrationField("country", e.target.value)
                    }
                    required
                    value={details.country}
                  >
                    <option value="">Select a country</option>
                    {countries.map((country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="register-state">State or province</label>
                  <input
                    autoComplete="address-level1"
                    id="register-state"
                    name="state"
                    onChange={(e) =>
                      updateRegistrationField("state", e.target.value)
                    }
                    required
                    value={details.state}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-city">City</label>
                  <input
                    autoComplete="address-level2"
                    id="register-city"
                    name="city"
                    onChange={(e) =>
                      updateRegistrationField("city", e.target.value)
                    }
                    required
                    value={details.city}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-zip">Zip or postal code</label>
                  <input
                    autoComplete="postal-code"
                    id="register-zip"
                    name="zipCode"
                    onChange={(e) =>
                      updateRegistrationField("zipCode", e.target.value)
                    }
                    required
                    value={details.zipCode}
                  />
                </div>
                <div className="field field-full">
                  <label htmlFor="register-address">Street address</label>
                  <input
                    autoComplete="street-address"
                    id="register-address"
                    name="address"
                    onChange={(e) =>
                      updateRegistrationField("address", e.target.value)
                    }
                    placeholder="House number, street, apartment"
                    required
                    value={details.address}
                  />
                </div>
              </div>
            )}

            {registerStep === 3 && (
              <div className="register-fields-grid">
                <div className="field">
                  <label htmlFor="register-account-type">Account type</label>
                  <select
                    id="register-account-type"
                    name="accountType"
                    onChange={(e) =>
                      updateRegistrationField("accountType", e.target.value)
                    }
                    required
                    value={details.accountType}
                  >
                    <option value="">Select account type</option>
                    {accountTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="register-currency">Account currency</label>
                  <select
                    id="register-currency"
                    name="accountCurrency"
                    onChange={(e) =>
                      updateRegistrationField("accountCurrency", e.target.value)
                    }
                    required
                    value={details.accountCurrency}
                  >
                    <option value="">Select currency</option>
                    {currencies.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {registerStep === 4 && (
              <>
                <p className="register-security-note">
                  Choose questions only you can answer. Your answers are stored
                  as secure hashes and are never shown to administrators.
                </p>
                <div className="register-fields-grid">
                  <div className="field">
                    <label htmlFor="security-question-1">Security question 1</label>
                    <input
                      autoComplete="off"
                      id="security-question-1"
                      maxLength={160}
                      name="securityQuestion1"
                      onChange={(e) =>
                        updateRegistrationField("securityQuestion1", e.target.value)
                      }
                      required
                      value={details.securityQuestion1}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="security-answer-1">Answer 1</label>
                    <input
                      autoComplete="off"
                      id="security-answer-1"
                      maxLength={200}
                      minLength={3}
                      name="securityAnswer1"
                      onChange={(e) =>
                        updateRegistrationField("securityAnswer1", e.target.value)
                      }
                      required
                      type="password"
                      value={details.securityAnswer1}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="security-question-2">Security question 2</label>
                    <input
                      autoComplete="off"
                      id="security-question-2"
                      maxLength={160}
                      name="securityQuestion2"
                      onChange={(e) =>
                        updateRegistrationField("securityQuestion2", e.target.value)
                      }
                      required
                      value={details.securityQuestion2}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="security-answer-2">Answer 2</label>
                    <input
                      autoComplete="off"
                      id="security-answer-2"
                      maxLength={200}
                      minLength={3}
                      name="securityAnswer2"
                      onChange={(e) =>
                        updateRegistrationField("securityAnswer2", e.target.value)
                      }
                      required
                      type="password"
                      value={details.securityAnswer2}
                    />
                  </div>
                </div>
              </>
            )}

            {registerStep === 5 && (
              <>
                <p className="register-security-note">
                  Use a strong, unique password. Never use your password or PIN
                  as a security-question answer.
                </p>
                <div className="register-fields-grid">
                  <div className="field">
                    <label htmlFor="register-password">Create a password</label>
                    <input
                      autoComplete="new-password"
                      id="register-password"
                      minLength={12}
                      name="password"
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 12 characters"
                      required
                      type={isPasswordVisible ? "text" : "password"}
                      value={password}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="register-password-confirmation">
                      Re-enter password
                    </label>
                    <input
                      autoComplete="new-password"
                      id="register-password-confirmation"
                      minLength={12}
                      name="passwordConfirmation"
                      onChange={(e) => setPasswordConfirmation(e.target.value)}
                      placeholder="Re-enter your password"
                      required
                      type={isPasswordVisible ? "text" : "password"}
                      value={passwordConfirmation}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="register-transaction-pin">Create transaction PIN</label>
                    <input
                      autoComplete="off"
                      id="register-transaction-pin"
                      inputMode="numeric"
                      maxLength={8}
                      minLength={4}
                      name="transactionPin"
                      onChange={(e) =>
                        updateRegistrationField("transactionPin", e.target.value)
                      }
                      pattern="[0-9]{4,8}"
                      placeholder="4 to 8 digits"
                      required
                      type="password"
                      value={details.transactionPin}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="register-transaction-pin-confirmation">
                      Confirm transaction PIN
                    </label>
                    <input
                      autoComplete="off"
                      id="register-transaction-pin-confirmation"
                      inputMode="numeric"
                      maxLength={8}
                      minLength={4}
                      onChange={(e) => setTransactionPinConfirmation(e.target.value)}
                      pattern="[0-9]{4,8}"
                      placeholder="Re-enter your PIN"
                      required
                      type="password"
                      value={transactionPinConfirmation}
                    />
                  </div>
                </div>
                <label className="remember-row register-terms">
                  <input
                    checked={acceptTerms}
                    name="acceptTerms"
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    required
                    type="checkbox"
                  />
                  I agree to Surecrest Bank&apos;s terms and privacy notice.
                </label>
              </>
            )}

            {registerStep === 5 && (
              <label className="remember-row">
                <input
                  checked={isPasswordVisible}
                  onChange={(e) => setIsPasswordVisible(e.target.checked)}
                  type="checkbox"
                />
                Show password
              </label>
            )}

            <div className="auth-actions register-actions">
              {registerStep === 1 ? (
                <Link className="button button-outline" href="/login">
                  Cancel
                </Link>
              ) : (
                <button
                  className="button button-outline"
                  onClick={handleBack}
                  type="button"
                >
                  Back
                </button>
              )}
              <button className="button button-primary" type="submit">
                {registerStep < TOTAL_STEPS ? "Next" : "Create account"}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor={mode === "login" ? "login-id" : "email"}>
                {mode === "login" ? "User ID" : "Email address"}
              </label>
              <input
                autoComplete={mode === "login" ? "username" : "email"}
                id={mode === "login" ? "login-id" : "email"}
                inputMode={mode === "login" ? "numeric" : undefined}
                maxLength={mode === "login" ? 10 : undefined}
                minLength={mode === "login" ? 10 : undefined}
                name={mode === "login" ? "loginId" : "email"}
                pattern={mode === "login" ? "[0-9]{10}" : undefined}
                placeholder={mode === "login" ? "0009292532" : "name@example.com"}
                required
                type={mode === "login" ? "text" : "email"}
              />
              {mode === "login" && (
                <label className="remember-row">
                  <input name="remember" type="checkbox" />
                  Remember my account
                </label>
              )}
            </div>
            {mode === "login" && (
              <div className="field">
                <div className="password-row">
                  <label htmlFor="password">Password</label>
                  <span className="auth-recovery-links">
                    <Link href="/forgot-user-id">Forgot User ID?</Link>
                    <Link href="/reset-password">Forgot password?</Link>
                  </span>
                </div>
                <input
                  autoComplete="current-password"
                  id="password"
                  minLength={12}
                  name="password"
                  placeholder="At least 12 characters"
                  required
                  type={isPasswordVisible ? "text" : "password"}
                />
                <label className="remember-row">
                  <input
                    checked={isPasswordVisible}
                    onChange={(e) => setIsPasswordVisible(e.target.checked)}
                    type="checkbox"
                  />
                  Show password
                </label>
              </div>
            )}
            <div className="auth-actions">
              <button
                className="button button-primary"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting
                  ? "Please wait..."
                  : (submitLabel ?? (mode === "login" ? "Sign on" : "Send"))}
              </button>
            </div>
          </>
        )}
        {message && (
          <p aria-live="polite" className="auth-message" role="status">
            {message}
          </p>
        )}
      </form>
      {mode === "login" && loginError && (
        <div
          aria-atomic="true"
          aria-live="assertive"
          className={`auth-toast${isLoginErrorVisible ? " auth-toast-visible" : ""}`}
          key={loginError.id}
          role="alert"
        >
          {loginError.message}
        </div>
      )}
      {mode === "login" ? (
        <div className="auth-switch">
          <span>New to Surecrest Bank?</span>
          <Link href="/register">Create an account</Link>
        </div>
      ) : (
        <div className="auth-switch">
          <span>
            {mode === "user-id"
              ? "Remembered your User ID?"
              : "Already have an account?"}
          </span>
          <Link href="/login">Sign in</Link>
        </div>
      )}
    </>
  );
}
