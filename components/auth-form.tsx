"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

type AuthMode = "login" | "register" | "reset";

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
  | "securityQuestion"
  | "securityAnswer"
  | "pin";

type RegistrationDetails = Record<RegistrationField, string>;

const TOTAL_STEPS = 4;

const messages: Record<AuthMode, string> = {
  login: "Sign in is not connected to an authentication service yet.",
  register: "Account creation is not connected to an authentication service yet.",
  reset: "Password recovery is not connected to an email service yet.",
};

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
    description: "Choose your account preferences and security details.",
  },
  4: {
    title: "Secure your account",
    description: "Choose a unique password for your Apex account.",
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
  securityQuestion: "",
  securityAnswer: "",
  pin: "",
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

const securityQuestions = [
  "What is your favorite actor",
  "What is your favorite singer",
  "What is your favorite sports team",
  "What is your mother's Maiden Name",
  "What is your pet's name",
  "What is the model of your first car",
  "What is the name of the street you grew up on",
];

const accountTypes = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "current", label: "Current" },
];

const currencies = ["USD", "EUR", "GBP", "CAD"];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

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
}: {
  mode: AuthMode;
  submitLabel?: string;
}) {
  const [message, setMessage] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [registerStep, setRegisterStep] = useState(1);
  const [registrationDetails, setRegistrationDetails] = useState(
    emptyRegistrationDetails,
  );
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  function updateRegistrationField(field: RegistrationField, value: string) {
    setRegistrationDetails((details) => ({ ...details, [field]: value }));
  }

  function handleImageChange(file: File | null) {
    if (file && file.size > MAX_IMAGE_BYTES) {
      setMessage("Profile photo must be smaller than 5 MB.");
      setProfileImage(null);
      return;
    }
    setMessage("");
    setProfileImage(file);
  }

  function buildRegistrationFormData() {
    const body = new FormData();

    (Object.keys(registrationDetails) as RegistrationField[]).forEach((key) => {
      body.append(key, registrationDetails[key].trim());
    });

    body.append("password", password);
    body.append("acceptTerms", String(acceptTerms));

    if (profileImage) {
      body.append("image", profileImage);
    }

    return body;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (mode === "register" && registerStep < TOTAL_STEPS) {
      setMessage("");
      setRegisterStep((step) => step + 1);
      return;
    }

    if (mode === "register") {
      if (password !== passwordConfirmation) {
        setMessage("The passwords do not match. Please try again.");
        return;
      }

      // The payload is ready to send once your backend is connected:
      //
      //   const response = await fetch("/api/register", {
      //     method: "POST",
      //     body: buildRegistrationFormData(),
      //   });
      //
      const payload = buildRegistrationFormData();
      void payload;
    }

    setMessage(messages[mode]);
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
                    max={latestAdultBirthDate()}
                    name="dob"
                    onChange={(e) =>
                      updateRegistrationField("dob", e.target.value)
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
                <div className="field">
                  <label htmlFor="register-image">
                    Profile photo (optional)
                  </label>
                  <input
                    accept="image/*"
                    id="register-image"
                    name="image"
                    onChange={(e) =>
                      handleImageChange(e.target.files?.[0] ?? null)
                    }
                    type="file"
                  />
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
                <div className="field field-full">
                  <label htmlFor="register-security-question">
                    Security question
                  </label>
                  <select
                    id="register-security-question"
                    name="securityQuestion"
                    onChange={(e) =>
                      updateRegistrationField("securityQuestion", e.target.value)
                    }
                    required
                    value={details.securityQuestion}
                  >
                    <option value="">Select a security question</option>
                    {securityQuestions.map((question) => (
                      <option key={question} value={question}>
                        {question}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="register-security-answer">
                    Security answer
                  </label>
                  <input
                    autoComplete="off"
                    id="register-security-answer"
                    name="securityAnswer"
                    onChange={(e) =>
                      updateRegistrationField("securityAnswer", e.target.value)
                    }
                    required
                    value={details.securityAnswer}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-pin">4-digit PIN</label>
                  <input
                    autoComplete="off"
                    id="register-pin"
                    inputMode="numeric"
                    maxLength={4}
                    minLength={4}
                    name="pin"
                    onChange={(e) =>
                      updateRegistrationField(
                        "pin",
                        e.target.value.replace(/\D/g, "").slice(0, 4),
                      )
                    }
                    pattern="[0-9]{4}"
                    placeholder="4 digits"
                    required
                    title="Enter exactly 4 digits"
                    type={isPasswordVisible ? "text" : "password"}
                    value={details.pin}
                  />
                </div>
              </div>
            )}

            {registerStep === 4 && (
              <>
                <p className="register-security-note">
                  Account creation is not connected yet. Do not use a password
                  that you use for another service.
                </p>
                <div className="register-fields-grid">
                  <div className="field">
                    <label htmlFor="register-password">Create a password</label>
                    <input
                      autoComplete="new-password"
                      id="register-password"
                      minLength={8}
                      name="password"
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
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
                      minLength={8}
                      name="passwordConfirmation"
                      onChange={(e) => setPasswordConfirmation(e.target.value)}
                      placeholder="Re-enter your password"
                      required
                      type={isPasswordVisible ? "text" : "password"}
                      value={passwordConfirmation}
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
                  I agree to Apex Mortgage&apos;s terms and privacy notice.
                </label>
              </>
            )}

            {(registerStep === 3 || registerStep === 4) && (
              <label className="remember-row">
                <input
                  checked={isPasswordVisible}
                  onChange={(e) => setIsPasswordVisible(e.target.checked)}
                  type="checkbox"
                />
                {registerStep === 3 ? "Show PIN" : "Show password"}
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
              <label htmlFor={mode === "login" ? "user-id" : "email"}>
                {mode === "login" ? "User ID" : "Email address"}
              </label>
              <input
                autoComplete={mode === "login" ? "username" : "email"}
                id={mode === "login" ? "user-id" : "email"}
                name={mode === "login" ? "userId" : "email"}
                placeholder={
                  mode === "login" ? "Enter your user ID" : "name@example.com"
                }
                required
                type={mode === "login" ? "tel" : "email"}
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
                  <Link href="/reset-password">Forgot password?</Link>
                </div>
                <input
                  autoComplete="current-password"
                  id="password"
                  minLength={8}
                  name="password"
                  placeholder="At least 8 characters"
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
              {mode === "login" && (
                <Link className="button button-outline" href="/register">
                  Register
                </Link>
              )}
              <button className="button button-primary" type="submit">
                {submitLabel ?? (mode === "login" ? "Sign on" : "Send")}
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
      {mode === "login" ? (
        <div className="auth-switch">
          <span>New to Apex?</span>
          <Link href="/register">Create an account</Link>
        </div>
      ) : (
        <div className="auth-switch">
          <span>
            {mode === "reset"
              ? "Remembered your password?"
              : "Already have an account?"}
          </span>
          <Link href="/login">Sign in</Link>
        </div>
      )}
    </>
  );
}
