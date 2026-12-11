import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  DEFAULT_PHONE_COUNTRY_CODE,
  PHONE_COUNTRY_CODES,
  getCompletionBannerState,
  formatProfileData,
  getMissingStudentProfileFields,
  parseProfilePhone,
  triggerCompletionAction,
  validateAndFormatProfilePhone,
} from "../web/src/features/profile/profileUtils.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("profile page wires edit, authenticated download, avatar upload, and completion actions", async () => {
  const page = await read("../web/src/app/profile/page.jsx");
  const header = await read("../web/src/features/profile/ProfileHeader.jsx");
  const banner = await read("../web/src/features/profile/CompletionBanner.jsx");
  const editor = await read("../web/src/features/profile/ProfileEditor.jsx");

  assert.match(page, /onEdit=\{openProfileEditor\}/);
  assert.match(page, /onDownloadResume=\{downloadResume\}/);
  assert.match(page, /onAvatarFile=\{uploadAvatar\}/);
  assert.match(page, /const openProfileEditor = useCallback\(\(\) =>/);
  assert.match(page, /onComplete=\{openProfileEditor\}/);
  assert.match(header, /onClick=\{onEdit\}/);
  assert.match(header, /onClick=\{onDownloadResume\}/);
  assert.match(header, /data\.resumeUrl \? \(/);
  assert.match(header, /onChange=\{\(event\) =>/);
  assert.match(banner, /onClick=\{handleComplete\}/);
  assert.match(banner, /triggerCompletionAction\(onComplete\)/);
  assert.match(banner, /getCompletionBannerState\(percentage, missingFields\)/);
  assert.match(banner, /hidden=\{!visible\}/);
  assert.match(banner, /aria-hidden=\{!visible\}/);
  assert.match(banner, /visible \? "flex" : "hidden"/);
  assert.match(banner, /\{safePercentage\}% Profile Complete/);
  assert.match(editor, /onSubmit=\{handleSubmit\}/);
  assert.match(editor, /await onSaved\(payload\)/);
  assert.match(editor, /await uploadService\.uploadResume\(file\)/);
  assert.match(editor, /window\.confirm\("Discard your unsaved profile changes\?/);
  assert.match(page, /setData\(formatProfileData\(response\.data\)\)/);
});

test("student Settings camera opens avatar picker and saves the returned profile icon", async () => {
  const settings = await read("../web/src/app/settings/page.jsx");
  assert.match(settings, /const avatarInput = useRef\(null\)/);
  assert.match(settings, /ref=\{avatarInput\} type="file" accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(settings, /onClick=\{\(\) => avatarInput\.current\?\.click\(\)\}/);
  assert.match(settings, /onChange=\{handleAvatarUpload\}/);
  assert.match(settings, /uploadService\.uploadAvatar\(file\)/);
  assert.match(settings, /setProfileIcon\(avatarUrl\)/);
  assert.match(settings, /setProfileIcon\(user\.profileIcon \|\| user\.avatarUrl \|\| ""\)/);
  assert.match(settings, /profileIcon: user\.profileIcon \|\| user\.avatarUrl/);
});

test("profile view model maps API fields to the header display contract", () => {
  const view = formatProfileData({
    name: "Asha",
    email: "asha@example.com",
    roleTag: "Contributor",
    emailVerified: true,
    headline: "Frontend Engineer",
    profileIcon: "/uploads/avatars/asha.png",
    resumeUrl: "https://storage.example/resume",
  });
  assert.deepEqual(
    { name: view.name, email: view.email, role: view.role, isVerified: view.isVerified, headline: view.headline, profileIcon: view.profileIcon, resumeUrl: view.resumeUrl },
    { name: "Asha", email: "asha@example.com", role: "Contributor", isVerified: true, headline: "Frontend Engineer", profileIcon: "/uploads/avatars/asha.png", resumeUrl: "https://storage.example/resume" }
  );
});

test("completion banner is visible and displays 90 percent", () => {
  const state = getCompletionBannerState(90);
  assert.deepEqual(state, { percentage: 90, visible: true });
});

test("completion banner remains visible for every incomplete percentage", () => {
  for (const percentage of [0, 1, 50, 99]) {
    assert.equal(getCompletionBannerState(percentage).visible, true, `${percentage}% should be visible`);
  }
});

test("completion banner is hidden at 100 percent even if missing fields are reported", () => {
  assert.deepEqual(getCompletionBannerState(100), { percentage: 100, visible: false });
  assert.deepEqual(getCompletionBannerState(100, ["Resume"]), { percentage: 100, visible: false });
  assert.deepEqual(getCompletionBannerState(99, ["Resume"]), { percentage: 99, visible: true });
});

test("clicking the completion action invokes the editor-opening callback", async () => {
  const page = await read("../web/src/app/profile/page.jsx");
  const banner = await read("../web/src/features/profile/CompletionBanner.jsx");
  let editorOpen = false;
  const openProfileEditor = () => { editorOpen = true; };

  triggerCompletionAction(openProfileEditor);

  assert.equal(editorOpen, true);
  assert.match(page, /onComplete=\{openProfileEditor\}/);
  assert.match(banner, /onClick=\{handleComplete\}/);
});

test("completion helper reports fields missing under the backend student policy", () => {
  const missing = getMissingStudentProfileFields({ name: "Student", headline: "Engineer" });
  assert.deepEqual(missing, [
    "About you",
    "Location",
    "Profile photo",
    "College or university",
    "Course",
    "Branch",
    "Graduation year",
    "At least one skill",
    "At least one project",
    "Resume",
    "Portfolio, GitHub, or LinkedIn link",
    "Certification or achievement",
  ]);

  const complete = getMissingStudentProfileFields({
    name: "Student",
    headline: "Engineer",
    bio: "About",
    location: "City",
    profileIcon: "/avatar.png",
    college: "College",
    course: "BSc",
    branch: "CS",
    graduationYear: 2027,
    skills: [{ name: "JavaScript" }],
    projects: [{ title: "App" }],
    resumeUrl: "/uploads/resumes/student.pdf",
    githubUrl: "https://github.com/student",
    certifications: [{ name: "Certificate" }],
  });
  assert.deepEqual(complete, []);
});

test("student profile phone helpers default to +91, preserve existing numbers, and enforce country code", () => {
  assert.equal(DEFAULT_PHONE_COUNTRY_CODE, "+91");
  assert.equal(PHONE_COUNTRY_CODES[0]?.code, "+91");

  // Empty phone defaults country code to +91 and stays optional on save
  assert.deepEqual(parseProfilePhone(""), { countryCode: "+91", phoneNumber: "" });
  assert.deepEqual(validateAndFormatProfilePhone("", ""), {
    isValid: true,
    value: "",
    error: "",
  });
  assert.deepEqual(validateAndFormatProfilePhone("+91", "   "), {
    isValid: true,
    value: "",
    error: "",
  });

  // Preserve saved phone numbers across +91, other known codes, custom codes, and legacy local numbers
  assert.deepEqual(parseProfilePhone("+91 9876543210"), {
    countryCode: "+91",
    phoneNumber: "9876543210",
  });
  assert.deepEqual(parseProfilePhone("+919876543210"), {
    countryCode: "+91",
    phoneNumber: "9876543210",
  });
  assert.deepEqual(parseProfilePhone("+44 7700 900077"), {
    countryCode: "+44",
    phoneNumber: "7700 900077",
  });
  assert.deepEqual(parseProfilePhone("+971 50 123 4567"), {
    countryCode: "+971",
    phoneNumber: "50 123 4567",
  });
  assert.deepEqual(parseProfilePhone("+353 87 123 4567"), {
    countryCode: "+353",
    phoneNumber: "87 123 4567",
  });
  assert.deepEqual(parseProfilePhone("9876543210"), {
    countryCode: "+91",
    phoneNumber: "9876543210",
  });

  // Non-empty phone requires a non-empty country code
  const missingCode = validateAndFormatProfilePhone("", "9876543210");
  assert.equal(missingCode.isValid, false);
  assert.equal(missingCode.value, "");
  assert.match(missingCode.error, /country calling code/i);

  // Saves selected calling code + number cleanly
  assert.deepEqual(validateAndFormatProfilePhone("+44", "7700 900077"), {
    isValid: true,
    value: "+44 7700 900077",
    error: "",
  });
  assert.deepEqual(validateAndFormatProfilePhone("+91", "9876543210"), {
    isValid: true,
    value: "+91 9876543210",
    error: "",
  });

  // Rejects too-short phone numbers
  const tooShort = validateAndFormatProfilePhone("+91", "123");
  assert.equal(tooShort.isValid, false);
  assert.match(tooShort.error, /7 to 15 digits/i);
});

test("student profile editor and settings render side-by-side country code and inline phone validation", async () => {
  const editor = await read("../web/src/features/profile/ProfileEditor.jsx");
  const settings = await read("../web/src/app/settings/page.jsx");

  for (const source of [editor, settings]) {
    assert.match(source, /parseProfilePhone/);
    assert.match(source, /validateAndFormatProfilePhone/);
    assert.match(source, /flex items-center gap-2/);
    assert.match(source, /aria-label="Country calling code"/);
    assert.match(source, /<option value="">Select code<\/option>/);
    assert.match(source, /PHONE_COUNTRY_CODES\.map/);
    assert.match(source, /min-w-0 flex-1/);
    assert.match(source, /role="alert"/);
  }
});
