export interface Tool {
  slug: string;
  name: string;
  description: string;
  /**
   * A tool that is not published yet. It is dropped from every list below unless
   * BELUN_INCLUDE_STAGED=1, and its pages live in the optional folder
   * src/staged-pages/ (see astro.config.ts). Publishing it removes this flag.
   * Keep it on its own line.
   */
  staged?: boolean;
}

/** True only for preview builds that include unpublished tools: BELUN_INCLUDE_STAGED=1. */
export function includeStaged(): boolean {
  return typeof process !== "undefined" && process.env?.BELUN_INCLUDE_STAGED === "1";
}

function withoutStaged(list: Category[]): Category[] {
  if (includeStaged()) return list;
  return list.map((c) => ({ ...c, tools: c.tools.filter((t) => !t.staged) }));
}

export interface Category {
  slug: string;
  label: string;
  /** One-liner shown on the home page category card */
  tagline: string;
  /** SEO H1 for the category landing page */
  heading: string;
  /** SEO <title> for the category landing page */
  title: string;
  /** SEO meta description for the category landing page */
  metaDescription: string;
  /** Intro paragraph shown below H1 on the category landing page */
  intro: string;
  tools: Tool[];
}

export const categories: Category[] = withoutStaged([
  {
    slug: "text",
    label: "Text",
    tagline: "Word counters, case converters, encoders, and text utilities.",
    heading: "Free Text Tools Online — No Signup, Runs in Your Browser",
    title: "Free Text Tools Online — Word Counter & More | belun.app",
    metaDescription:
      "Online text tools: word, character and speaking-time counters, spell and grammar checks, case converter, text diff and more.",
    intro:
      "Tools for text that is already written: counters for words, characters and speaking time, spelling and grammar checks, case and line-break fixes, sorting, find and replace, and a side-by-side diff. The character counter lists the limits of common platforms, from an SMS segment to a YouTube title.",
    tools: [
      {
        slug: "ai-text-cleaner",
        name: "AI Text Cleaner",
        description: "Remove em dashes, curly quotes, and invisible characters from AI text.",
      },
      {
        slug: "whitespace-remover",
        name: "Whitespace Remover",
        description:
          "Remove extra spaces or all spaces, tabs, blank lines and invisible characters.",
      },
      {
        slug: "word-counter",
        name: "Word Counter",
        description: "Words, characters, sentences, reading time.",
      },
      {
        slug: "words-to-minutes-calculator",
        name: "Words to Minutes Calculator",
        description: "How long a script takes to say at slow, average and fast pace.",
      },
      {
        slug: "character-counter",
        name: "Character Counter",
        description: "Count characters with and without spaces.",
      },
      {
        slug: "grammar-checker",
        name: "Grammar Checker",
        description: "Check text for repeated words, a/an errors, and punctuation issues.",
      },
      {
        slug: "text-case-converter",
        name: "Text Case Converter",
        description: "Convert text to UPPER, lower, Title, camelCase, snake_case, and more.",
      },
      {
        slug: "plagiarism-checker",
        name: "Text Similarity Checker",
        description: "Compare two texts for overlapping words and matching sentences.",
      },
      {
        slug: "spell-checker",
        name: "Spell Checker",
        description: "Find and highlight spelling mistakes in pasted text.",
      },
      {
        slug: "lorem-ipsum-generator",
        name: "Lorem Ipsum Generator",
        description: "Generate placeholder Lorem Ipsum text paragraphs.",
      },
      {
        slug: "text-diff",
        name: "Text Diff",
        description: "Compare two texts side-by-side and highlight the differences.",
      },
      {
        slug: "markdown-to-html",
        name: "Markdown to HTML",
        description: "Convert Markdown text to formatted HTML instantly.",
      },
      {
        slug: "readability-checker",
        name: "Readability Checker",
        description: "Measure Flesch-Kincaid readability score and grade level.",
      },
      {
        slug: "text-reverser",
        name: "Text Reverser",
        description: "Reverse text backwards, flip it upside down, or swap word order.",
      },
      {
        slug: "word-frequency-counter",
        name: "Word Frequency Counter",
        description: "Count how often each word and keyword appears, ranked by frequency.",
      },
      {
        slug: "text-line-sorter",
        name: "Text Line Sorter",
        description: "Sort lines alphabetically, by length, or numerically; remove duplicates.",
      },
      {
        slug: "remove-line-breaks",
        name: "Remove Line Breaks",
        description: "Strip or replace line breaks, with paragraph spacing kept intact.",
      },
      {
        slug: "find-and-replace-text",
        name: "Find and Replace Text",
        description: "Bulk find and replace with regex, whole-word matching, and case options.",
      },
      {
        slug: "text-repeater",
        name: "Text Repeater",
        description: "Repeat a word, sentence, or emoji X times with separators and numbering.",
      },
      {
        slug: "text-to-ascii-art-generator",
        name: "Text to ASCII Art Generator",
        description: "Turn text into a big ASCII art banner in seven FIGlet-style fonts.",
      },
      {
        slug: "fancy-text-generator",
        name: "Fancy Text Generator",
        description:
          "Convert text into 23 Unicode styles — bold, script, fraktur, circled, small caps.",
      },
    ],
  },
  {
    slug: "dev",
    label: "Developer",
    tagline: "JSON, Base64, URL, DNS, regex, hash, and other dev utilities.",
    heading: "Free Developer Tools Online — JSON, Base64, URL & More",
    title: "Free Developer Tools Online — JSON, Base64, URL Encoder",
    metaDescription:
      "Developer tools online: JSON, XML, HTML and SQL formatters, Base64 and URL encoders, hash, UUID and JWT tools, CSS generators and DNS lookup.",
    intro:
      "Utilities for everyday development work: formatters and validators for JSON, XML, HTML and SQL; encoders for Base64, URLs and HTML entities; hash, UUID, JWT and cron tools; CSS generators for gradients, shadows, flexbox and grid. DNS lookup and a webhook tester cover the network side.",
    tools: [
      {
        slug: "webhook-tester",
        name: "Webhook Tester",
        description: "Get a unique URL that captures and inspects incoming HTTP webhooks.",
      },
      {
        slug: "json-formatter",
        name: "JSON Formatter",
        description: "Format, validate, and minify JSON.",
      },
      {
        slug: "url-encoder",
        name: "URL Encoder / Decoder",
        description: "Percent-encode and decode URL strings.",
      },
      {
        slug: "base64",
        name: "Base64 Encoder / Decoder",
        description: "Encode text to Base64 or decode it back.",
      },
      {
        slug: "dns-lookup",
        name: "DNS Lookup",
        description: "Query A, AAAA, MX, TXT, CNAME, and NS records.",
      },
      {
        slug: "color-converter",
        name: "Color Converter",
        description: "Convert colors between HEX, RGB, HSL, and HSV formats.",
      },
      {
        slug: "hash-generator",
        name: "Hash Generator",
        description: "Generate MD5, SHA-1, SHA-256, and SHA-512 hashes from text.",
      },
      {
        slug: "uuid-generator",
        name: "UUID Generator",
        description: "Generate random UUID v4 identifiers for development and testing.",
      },
      {
        slug: "timestamp-converter",
        name: "Timestamp Converter",
        description: "Convert Unix timestamps to human-readable dates and vice versa.",
      },
      {
        slug: "css-minifier",
        name: "CSS Minifier",
        description: "Minify and compress CSS code to reduce file size.",
      },
      {
        slug: "regex-tester",
        name: "Regex Tester",
        description: "Test regular expressions against sample text with live match highlighting.",
      },
      {
        slug: "number-base-converter",
        name: "Number Base Converter",
        description: "Convert numbers between binary, octal, decimal, and hexadecimal.",
      },
      {
        slug: "text-to-binary",
        name: "Text to Binary",
        description: "Convert text to binary (UTF-8 bytes) and back.",
      },
      {
        slug: "chmod-calculator",
        name: "Chmod Calculator",
        description:
          "Convert Unix file permissions between numeric (755) and symbolic (rwxr-xr-x) forms.",
      },
      {
        slug: "text-to-hex-converter",
        name: "Text to Hex Converter",
        description: "Convert text to hexadecimal and decode hex back to readable text.",
      },
      {
        slug: "jwt-decoder",
        name: "JWT Decoder",
        description: "Decode and inspect a JSON Web Token's header, payload, and signature.",
      },
      {
        slug: "cron-expression-generator",
        name: "Cron Expression Generator",
        description: "Build and explain cron schedules with next run times.",
      },
      {
        slug: "css-gradient-generator",
        name: "CSS Gradient Generator",
        description: "Visually build linear and radial CSS gradients and copy the code.",
      },
      {
        slug: "html-entity-encoder",
        name: "HTML Entity Encoder / Decoder",
        description: "Encode and decode HTML special characters like &, <, >, and quotes.",
      },
      {
        slug: "image-to-base64",
        name: "Image to Base64",
        description: "Convert an image to a Base64 data URI for HTML, CSS, or email.",
      },
      {
        slug: "xml-formatter",
        name: "XML Formatter",
        description: "Indent, check and minify XML; errors show the line and column.",
      },
      {
        slug: "html-formatter",
        name: "HTML Formatter",
        description: "Indent and prettify HTML markup instantly in the browser.",
      },
      {
        slug: "sql-formatter",
        name: "SQL Formatter",
        description: "Format, beautify, and minify SQL for MySQL, PostgreSQL, and SQL Server.",
      },
      {
        slug: "favicon-generator",
        name: "Favicon Generator",
        description: "Generate favicons from text or an image in every size, plus favicon.ico.",
      },
      {
        slug: "css-box-shadow-generator",
        name: "CSS Box Shadow Generator",
        description: "Build box-shadow code visually with offset, blur, spread, and layers.",
      },
      {
        slug: "color-contrast-checker",
        name: "Color Contrast Checker",
        description: "Test text and background colors against WCAG AA and AAA standards.",
      },
      {
        slug: "css-border-radius-generator",
        name: "CSS Border Radius Generator",
        description:
          "Build border-radius code visually with per-corner sliders and a live preview.",
      },
      {
        slug: "ip-subnet-calculator",
        name: "IP Subnet Calculator",
        description: "Get network, broadcast, host range, and masks from any IPv4 CIDR.",
      },
      {
        slug: "px-to-rem-converter",
        name: "PX to REM Converter",
        description: "Convert px, rem, and em with a custom root size and a live table.",
      },
      {
        slug: "color-palette-generator",
        name: "Color Palette Generator",
        description: "Harmonious palettes from any base color with HEX, RGB, and HSL codes.",
      },
      {
        slug: "text-encryption",
        name: "Text Encryption / Decryption",
        description: "Encrypt and decrypt text with a password using AES-256-GCM.",
      },
      {
        slug: "css-flexbox-generator",
        name: "CSS Flexbox Generator",
        description: "Set flex container and item properties visually, copy CSS and HTML.",
      },
      {
        slug: "css-grid-generator",
        name: "CSS Grid Generator",
        description: "Build a grid layout visually with tracks, gaps, and item spans.",
      },
      {
        slug: "cubic-bezier-easing-generator",
        name: "Cubic Bezier Easing Generator",
        description: "Design custom CSS animation easing curves and copy cubic-bezier().",
      },
      {
        slug: "markdown-table-generator",
        name: "Markdown Table Generator",
        description: "Build Markdown tables in a live grid and copy GitHub-flavored syntax.",
      },
      {
        slug: "credit-card-validator",
        name: "Credit Card Validator",
        description: "Check a card number against the Luhn checksum and detect its brand.",
      },
    ],
  },
  {
    slug: "math",
    label: "Math",
    tagline: "Calculators for geometry, percentages, finance, and statistics.",
    heading: "Free Math Tools Online — Calculators for Geometry & More",
    title: "Free Math Tools Online — Triangle Calculator & More | belun.app",
    metaDescription:
      "Online calculators for loans, mortgages and salary, BMI and calories, grades and GPA, percentages, fractions, dates and time.",
    intro:
      "Calculators grouped around money, health, school and time: loans, mortgages, compound interest and salary; BMI, calories, body fat and due dates; grades and GPA; days between dates and hours worked. Geometry, fractions, percentages and statistics sit next to a full scientific calculator.",
    tools: [
      {
        slug: "triangle-calculator",
        name: "Triangle Calculator",
        description: "Sides, angles and area with a step-by-step solution and a drawing.",
      },
      {
        slug: "percentage-calculator",
        name: "Percentage Calculator",
        description:
          "Calculate percentage of a number, percentage change, and percentage difference.",
      },
      {
        slug: "bmi-calculator",
        name: "BMI Calculator",
        description: "Calculate Body Mass Index from height and weight.",
      },
      {
        slug: "body-fat-calculator",
        name: "Body Fat Calculator",
        description: "Body fat percentage from tape measurements using the U.S. Navy method.",
      },
      {
        slug: "salary-to-hourly-calculator",
        name: "Salary to Hourly Calculator",
        description: "Convert a salary to hourly, daily, weekly, and monthly pay, and back.",
      },
      {
        slug: "age-calculator",
        name: "Age Calculator",
        description: "Calculate exact age in years, months, and days from a birthdate.",
      },
      {
        slug: "aspect-ratio-calculator",
        name: "Aspect Ratio Calculator",
        description: "Find the equivalent dimensions when scaling a rectangle.",
      },
      {
        slug: "loan-calculator",
        name: "Loan Calculator",
        description: "Calculate monthly payments, total interest, and amortization schedule.",
      },
      {
        slug: "tip-calculator",
        name: "Tip Calculator",
        description: "Calculate the tip, total bill, and each person's share when splitting.",
      },
      {
        slug: "calorie-calculator",
        name: "Calorie Calculator",
        description: "Calculate daily calorie needs (TDEE) and BMR from age, height, and weight.",
      },
      {
        slug: "compound-interest-calculator",
        name: "Compound Interest Calculator",
        description: "See the final amount, total interest, and year-by-year growth of savings.",
      },
      {
        slug: "burn-rate-calculator",
        name: "Burn Rate Calculator",
        description: "Gross burn, net burn, months of runway, and the date the cash runs out.",
      },
      {
        slug: "scientific-calculator",
        name: "Scientific Calculator",
        description: "Trigonometry, logarithms, powers, roots, factorial, and memory keys.",
      },
      {
        slug: "discount-calculator",
        name: "Discount Calculator",
        description: "Sale price, discount amount, savings, and stacked coupons.",
      },
      {
        slug: "statistics-calculator",
        name: "Statistics Calculator",
        description: "Mean, median, mode, range, standard deviation, and quartiles.",
      },
      {
        slug: "gpa-calculator",
        name: "GPA Calculator",
        description: "Grade point average from letter grades and credit hours.",
      },
      {
        slug: "grade-calculator",
        name: "Grade Calculator",
        description: "Test score percentage, letter grade, and a full grading chart.",
      },
      {
        slug: "fraction-calculator",
        name: "Fraction Calculator",
        description: "Add, subtract, multiply, and divide fractions with automatic simplification.",
      },
      {
        slug: "days-between-dates-calculator",
        name: "Days Between Dates Calculator",
        description: "Count the exact days, weeks, and months between two dates.",
      },
      {
        slug: "pace-calculator",
        name: "Pace Calculator",
        description: "Calculate running pace, finish time, or distance with a split chart.",
      },
      {
        slug: "time-duration-calculator",
        name: "Time Duration Calculator",
        description: "Hours and minutes between two times, with breaks and decimal hours.",
      },
      {
        slug: "time-card-calculator",
        name: "Time Card Calculator",
        description: "Weekly timesheet hours, overtime, decimal hours, and gross pay.",
      },
      {
        slug: "square-footage-calculator",
        name: "Square Footage Calculator",
        description: "Room and plot area in sq ft, sq m, and sq yd, with a materials estimate.",
      },
      {
        slug: "mortgage-calculator",
        name: "Mortgage Calculator",
        description: "Monthly mortgage payment with taxes, insurance, PMI, and HOA.",
      },
      {
        slug: "sales-tax-calculator",
        name: "Sales Tax Calculator",
        description: "Add sales tax to a price or work back from a tax-inclusive total.",
      },
      {
        slug: "sleep-calculator",
        name: "Sleep Calculator",
        description: "Best bedtimes or wake-up times based on 90-minute sleep cycles.",
      },
      {
        slug: "pregnancy-due-date-calculator",
        name: "Pregnancy Due Date Calculator",
        description:
          "Due date from your last period, conception, IVF transfer or an ultrasound, with week and trimester.",
      },
      {
        slug: "ovulation-calculator",
        name: "Ovulation Calculator",
        description:
          "Fertile window, ovulation date and next period dates from your last period and cycle length.",
      },
    ],
  },
  {
    slug: "image",
    label: "Image",
    tagline: "Convert, resize, compress, and edit images right in your browser.",
    heading: "Free Image Tools Online — Convert, Resize & More",
    title: "Free Image Tools Online — WebP Converter & More | belun.app",
    metaDescription:
      "Image tools online: convert JPG, PNG, WebP and HEIC, resize, crop, rotate, compress, remove EXIF, watermark, merge photos and OCR.",
    intro:
      "Tools for photos and graphics: convert between JPG, PNG, WebP and HEIC; resize, crop, rotate and compress; strip EXIF location data before sharing; add a watermark; join several pictures into one; and pull text out of a screenshot with OCR.",
    tools: [
      {
        slug: "image-converter",
        name: "Image Converter",
        description: "Convert images between JPG, PNG, and WebP.",
      },
      {
        slug: "image-resizer",
        name: "Image Resizer",
        description: "Resize images to exact pixel dimensions in the browser.",
      },
      {
        slug: "image-cropper",
        name: "Image Cropper",
        description: "Crop images to a custom rectangle or fixed aspect ratio in the browser.",
      },
      {
        slug: "rotate-flip-image",
        name: "Rotate / Flip Image",
        description: "Rotate photos by 90°, 180°, or any angle and mirror them in the browser.",
      },
      {
        slug: "heic-to-jpg-converter",
        name: "HEIC to JPG Converter",
        description: "Convert iPhone HEIC photos to JPG, PNG, or WebP in batches.",
      },
      {
        slug: "image-compressor",
        name: "Image Compressor",
        description: "Compress JPG, PNG, and WebP images with an adjustable quality slider.",
      },
      {
        slug: "exif-metadata-remover",
        name: "EXIF Metadata Remover",
        description: "Strip EXIF metadata and GPS location from photos, losslessly in the browser.",
      },
      {
        slug: "image-color-picker",
        name: "Image Color Picker",
        description: "Pick any pixel or a 5×5 average from an image: HEX, RGB, OKLCH, CSS name.",
      },
      {
        slug: "online-signature",
        name: "Online Signature",
        description: "Draw a signature and download it as a transparent PNG or SVG.",
      },
      {
        slug: "meme-generator",
        name: "Meme Generator",
        description: "Add top and bottom captions to any image and download a PNG.",
      },
      {
        slug: "image-watermark-tool",
        name: "Image Watermark Tool",
        description: "Stamp a text or logo watermark on photos, one at a time or in batches.",
      },
      {
        slug: "image-to-text-ocr",
        name: "Image to Text (OCR)",
        description: "Extract text from photos, screenshots, and scans in 34 languages.",
      },
      {
        slug: "merge-images",
        name: "Merge Images",
        description: "Combine two or more photos side by side, stacked, or in a grid.",
      },
    ],
  },
  {
    slug: "utility",
    label: "Utility",
    tagline: "Password generators, QR codes, and everyday online utilities.",
    heading: "Free Utility Tools Online — Password Generator & More",
    title: "Free Utility Tools Online — Password Generator & More | belun.app",
    metaDescription:
      "Everyday utilities: password and QR code generators, stopwatch and Pomodoro timer, random pickers, time zones, text to speech and IP check.",
    intro:
      "Everyday helpers: password and QR code generators, a stopwatch and a Pomodoro timer, random pickers for names, numbers, coins, dice and a wheel, time zone conversion, text to speech and dictation, plus quick checks of an IP address, location, screen resolution and typing speed.",
    tools: [
      {
        slug: "random-password-generator",
        name: "Random Password Generator",
        description: "Generate strong random passwords with custom length and character sets.",
      },
      {
        slug: "password-strength-checker",
        name: "Password Strength Checker",
        description:
          "Score password strength with entropy and estimated crack time, fully private.",
      },
      {
        slug: "qr-code-generator",
        name: "QR Code Generator",
        description: "Generate QR codes from any URL or text in the browser.",
      },
      {
        slug: "random-number-generator",
        name: "Random Number Generator",
        description: "Generate random numbers in a custom range, with an optional no-repeat mode.",
      },
      {
        slug: "stopwatch-timer",
        name: "Stopwatch / Timer",
        description: "Stopwatch with lap times and a countdown timer with full-screen mode.",
      },
      {
        slug: "ip-address-lookup",
        name: "IP Address Lookup",
        description: "Look up any IP or domain: country, city, ISP, ASN, and timezone.",
      },
      {
        slug: "what-is-my-ip",
        name: "What Is My IP",
        description: "See your public IP address instantly, with city, country, and ISP.",
      },
      {
        slug: "my-location",
        name: "My Location Finder",
        description: "Get your GPS coordinates and the raw browser geolocation response.",
      },
      {
        slug: "what-is-my-user-agent",
        name: "What Is My User Agent",
        description:
          "See your user agent, what each part means, and decode any string, crawler or log.",
      },
      {
        slug: "what-is-my-screen-resolution",
        name: "What Is My Screen Resolution",
        description:
          "Your resolution in real pixels, aspect ratio, refresh rate, viewport, inches and PPI.",
      },
      {
        slug: "online-notepad",
        name: "Online Notepad",
        description: "Distraction-free notes that autosave to your browser with a live word count.",
      },
      {
        slug: "random-name-picker",
        name: "Random Name Picker",
        description:
          "Draw fair winners from a list, or run Secret Santa with a private link for each person.",
      },
      {
        slug: "spin-the-wheel",
        name: "Spin the Wheel",
        description: "Spin your own wheel: custom odds, knockout mode, prizes that run out.",
      },
      {
        slug: "coin-flip",
        name: "Coin Flip",
        description: "Flip a virtual coin with fair 50/50 odds, history, and statistics.",
      },
      {
        slug: "dice-roller",
        name: "Dice Roller",
        description: "Roll virtual d4 to d20 dice with fair odds, totals, and history.",
      },
      {
        slug: "timezone-converter",
        name: "Timezone Converter",
        description: "Compare current times across world time zones and convert between them.",
      },
      {
        slug: "text-to-speech",
        name: "Text to Speech",
        description: "Read any text aloud with your browser's built-in voices.",
      },
      {
        slug: "speech-to-text",
        name: "Speech to Text",
        description: "Dictate into your microphone and get live text in 20 languages.",
      },
      {
        slug: "pomodoro-timer",
        name: "Pomodoro Timer",
        description:
          "Focus and break timer with tasks, a finish time and a day plan for your calendar.",
      },
      {
        slug: "barcode-generator",
        name: "Barcode Generator",
        description:
          "Code 128, EAN-13, UPC, GS1-128 and ten more barcodes: SVG, PNG, PDF, label sheets, reader.",
      },
      {
        slug: "word-cloud-generator",
        name: "Word Cloud Generator",
        description: "Turn any text into a downloadable word cloud image.",
      },
      {
        slug: "typing-speed-test",
        name: "Typing Speed Test",
        description: "Measure your WPM and accuracy with live error highlighting.",
      },
      {
        slug: "click-speed-test",
        name: "Click Speed Test",
        description: "Measure your clicks per second over 1 to 60 seconds, with a saved best.",
      },
      {
        slug: "emoji-picker",
        name: "Emoji Picker",
        description: "Search 780 emoji by keyword, pick a skin tone, and copy in one click.",
      },
      {
        slug: "chess-clock",
        name: "Chess Clock",
        description:
          "Chess clock for over-the-board games: increment, delay, stages, time odds, wake lock.",
      },
    ],
  },
  {
    slug: "convert",
    label: "Converter",
    tagline: "Unit converters for length, weight, temperature, volume, and more.",
    heading: "Free Converter Tools Online — Unit Converter & More",
    title: "Free Converter Tools Online — Unit Converter & More | belun.app",
    metaDescription:
      "Converters for units, currencies, Roman numerals, numbers to words, Morse code, and JSON, CSV, YAML, HTML and Markdown data.",
    intro:
      "Converters for measurements and data: units of length, weight, temperature and volume; currencies at daily rates; Roman numerals; numbers written out in words for cheques and contracts; Morse code; and data formats such as JSON, CSV, YAML, HTML and Markdown.",
    tools: [
      {
        slug: "base64-to-image",
        name: "Base64 to Image",
        description: "Decode a Base64 string or data URI back into a viewable image.",
      },
      {
        slug: "unit-converter",
        name: "Unit Converter",
        description: "Convert between units of length, weight, temperature, and volume.",
      },
      {
        slug: "html-to-markdown",
        name: "HTML to Markdown",
        description: "Convert HTML markup to clean Markdown text instantly.",
      },
      {
        slug: "json-to-csv-converter",
        name: "JSON to CSV Converter",
        description: "Convert JSON arrays to CSV for spreadsheet import.",
      },
      {
        slug: "svg-to-png-converter",
        name: "SVG to PNG Converter",
        description: "Convert SVG vector files to crisp PNG images in the browser.",
      },
      {
        slug: "csv-to-json-converter",
        name: "CSV to JSON Converter",
        description: "Convert CSV text or files to a clean JSON array.",
      },
      {
        slug: "morse-code-translator",
        name: "Morse Code Translator",
        description: "Translate text to Morse code and back, with audio playback.",
      },
      {
        slug: "url-slug-generator",
        name: "URL Slug Generator",
        description:
          "Turn any text into a clean, URL-friendly slug with accent and Cyrillic support.",
      },
      {
        slug: "roman-numeral-converter",
        name: "Roman Numeral Converter",
        description: "Convert numbers to Roman numerals and back, from 1 to 3999.",
      },
      {
        slug: "image-to-pdf",
        name: "Image to PDF",
        description: "Combine JPG, PNG, and WebP images into one PDF, with no upload.",
      },
      {
        slug: "json-to-yaml-converter",
        name: "JSON to YAML Converter",
        description: "Convert JSON to YAML and back, with validation.",
      },
      {
        slug: "number-to-words-converter",
        name: "Number to Words Converter",
        description: "Spell out numbers and money amounts for cheques, contracts, and invoices.",
      },
      {
        slug: "currency-converter",
        name: "Currency Converter",
        description: "Convert 160+ world currencies with daily-refreshed exchange rates.",
      },
    ],
  },
  {
    slug: "file",
    label: "File",
    tagline: "Merge, split, and reshape documents without uploading them anywhere.",
    heading: "Free File Tools Online — Merge PDFs in Your Browser",
    title: "Free File Tools Online — PDF Merger & More | belun.app",
    metaDescription:
      "File tools: merge PDF files into one, create a PDF invoice from line items, and verify downloads with MD5, SHA-1 and SHA-256 checksums.",
    intro:
      "Three file tools: merge several PDFs into one document, build a PDF invoice from line items with tax and discount, and check a download against its published MD5, SHA-1 or SHA-256 checksum. Splitting, compressing and converting PDFs live on the PDF hub, linked below.",
    tools: [
      {
        slug: "pdf-merger",
        name: "PDF Merger",
        description: "Combine several PDFs into one file, with no upload.",
      },
      {
        slug: "invoice-generator",
        name: "Invoice Generator",
        description: "Create a PDF invoice with line items, tax, and discount — no signup.",
      },
      {
        slug: "file-hash-checker",
        name: "File Hash Checker",
        description: "Verify a download with MD5, SHA-1, and SHA-256 checksums, no upload.",
      },
    ],
  },
  {
    slug: "pdf",
    label: "PDF",
    tagline: "Convert, split, and reshape PDF files entirely in your browser.",
    heading: "Free PDF Tools Online — Convert & Edit PDFs in Your Browser",
    title: "Free PDF Tools Online — PDF to Word & More | belun.app",
    metaDescription:
      "PDF tools: PDF to Word and Word to PDF, PDF to JPG, split, merge, delete, reorder and rotate pages, page numbers, sign and compress.",
    intro:
      "Tools for PDF files: convert to and from Word, turn pages into JPG or PNG, split a file or delete, reorder and rotate pages, stamp page numbers, sign, and shrink a PDF by recompressing its images. Merging PDFs and building a PDF from photos are listed below the main grid.",
    tools: [
      {
        slug: "pdf-to-word-converter",
        name: "PDF to Word Converter",
        description: "Convert PDF files to editable Word (.docx) documents, no upload.",
      },
      {
        slug: "pdf-splitter",
        name: "PDF Splitter",
        description: "Split a PDF into separate files or extract page ranges, no upload.",
      },
      {
        slug: "delete-pages-from-pdf",
        name: "Delete Pages from PDF",
        description: "Remove selected pages or ranges from a PDF and download the rest, no upload.",
      },
      {
        slug: "reorder-pdf-pages",
        name: "Reorder PDF Pages",
        description: "Rearrange PDF pages by dragging thumbnails or typing the order, no upload.",
      },
      {
        slug: "add-page-numbers-to-pdf",
        name: "Add Page Numbers to PDF",
        description: "Stamp page numbers onto a PDF with control over position, format, and font.",
      },
      {
        slug: "sign-pdf",
        name: "Sign PDF",
        description: "Draw or type a signature and drag it onto any page, no upload.",
      },
      {
        slug: "pdf-page-rotator",
        name: "PDF Page Rotator",
        description: "Rotate pages or a whole PDF by 90°, 180°, or 270°, no upload.",
      },
      {
        slug: "compress-pdf",
        name: "Compress PDF",
        description: "Shrink a PDF by re-compressing its images, no upload.",
      },
      {
        slug: "word-to-pdf-converter",
        name: "Word to PDF Converter",
        description: "Word (.docx) to PDF with tables and selectable text, no upload.",
      },
      {
        slug: "pdf-to-jpg-converter",
        name: "PDF to JPG Converter",
        description: "Turn PDF pages into JPG or PNG images at up to 300 DPI, no upload.",
      },
    ],
  },
  {
    slug: "seo",
    label: "SEO",
    tagline: "Meta tags, previews, and other search optimisation helpers.",
    heading: "Free SEO Tools Online — Meta Tags, Previews & More",
    title: "Free SEO Tools Online — Meta Tag Generator & More | belun.app",
    metaDescription:
      "SEO tools: meta tag generator, SERP snippet preview with pixel widths, UTM link builder, robots.txt and sitemap.xml generators.",
    intro:
      "Tools for on-page SEO: write title and description tags and see them as a Google result with pixel-width warnings, build Open Graph and Twitter Card tags, tag campaign links with UTM parameters, generate robots.txt and sitemap.xml, and measure keyword density.",
    tools: [
      {
        slug: "meta-tag-generator",
        name: "Meta Tag Generator",
        description: "Generate SEO, Open Graph, and Twitter Card meta tags with a live preview.",
      },
      {
        slug: "utm-campaign-url-builder",
        name: "UTM Campaign URL Builder",
        description: "Build trackable campaign URLs with utm_source, utm_medium, and utm_campaign.",
      },
      {
        slug: "robots-txt-generator",
        name: "Robots.txt Generator",
        description: "Build a valid robots.txt with allow/disallow rules and AI crawler blocking.",
      },
      {
        slug: "keyword-density-checker",
        name: "Keyword Density Checker",
        description: "Analyse word and phrase frequency with one-, two-, and three-word density.",
      },
      {
        slug: "serp-snippet-preview",
        name: "SERP Snippet Preview",
        description: "Preview a Google result with live pixel-width and truncation warnings.",
      },
      {
        slug: "xml-sitemap-generator",
        name: "XML Sitemap Generator",
        description: "Build sitemap.xml from URLs, a CSV, a folder or a crawl, and fix an old one.",
      },
    ],
  },
  {
    slug: "system",
    label: "System",
    tagline: "Test your microphone, webcam, keyboard, and other hardware in the browser.",
    heading: "Free Hardware Test Tools — Check Your Devices Online",
    title: "Free System Tools Online — Mic Test, Webcam Test | belun.app",
    metaDescription:
      "Hardware tests online: microphone test, webcam test, keyboard tester, gamepad tester with stick drift check, and dead pixel test.",
    intro:
      "Hardware checks for a computer or phone: microphone level and playback, webcam resolution and frame rate, every key of a keyboard, gamepad buttons and stick drift, and a full-screen colour cycle that exposes dead or stuck pixels. Each test reads the device through standard browser APIs once permission is granted.",
    tools: [
      {
        slug: "microphone-test",
        name: "Microphone Test",
        description: "Live level, record and playback, hear yourself, and a 10-second sound check.",
      },
      {
        slug: "webcam-test",
        name: "Webcam Test",
        description: "Live camera preview with resolution, frame rate, and a snapshot.",
      },
      {
        slug: "keyboard-tester",
        name: "Keyboard Tester",
        description: "Find dead, stuck and double-typing keys, test ghosting, see key codes.",
      },
      {
        slug: "gamepad-tester",
        name: "Gamepad Tester",
        description: "Live button, trigger, and stick readouts with a stick-drift check.",
      },
      {
        slug: "dead-pixel-test",
        name: "Dead Pixel Test",
        description: "Full-screen colour cycle that exposes dead, stuck, and hot pixels.",
      },
    ],
  },
  {
    slug: "media",
    label: "Media",
    tagline: "Keep time, record, and capture audio and video straight from the browser.",
    heading: "Free Media Tools Online — Metronome, Recorders, No Install",
    title: "Free Media Tools — Metronome & Voice Recorder | belun.app",
    metaDescription:
      "Media tools: metronome with tap tempo, tone generator, voice recorder with WAV export, screen recorder, MP3 trimmer, YouTube thumbnails.",
    intro:
      "Tools for sound and video: a metronome from 30 to 250 BPM with tap tempo, a tone generator for test signals and tuning, a voice recorder with WAV export, a screen recorder, a lossless MP3 trimmer, and a downloader for full-size YouTube thumbnails.",
    tools: [
      {
        slug: "online-metronome",
        name: "Online Metronome",
        description:
          "BPM click with tap tempo, time signatures, subdivisions and per-beat accents.",
      },
      {
        slug: "online-tone-generator",
        name: "Online Tone Generator",
        description:
          "Play any frequency from 1 Hz to 20 kHz as sine, square, sawtooth or triangle.",
      },
      {
        slug: "voice-recorder",
        name: "Online Voice Recorder",
        description: "Record your microphone with a live waveform, then download WebM or WAV.",
      },
      {
        slug: "screen-recorder",
        name: "Screen Recorder",
        description: "Capture your screen, window, or tab with audio and download the WebM.",
      },
      {
        slug: "audio-trimmer",
        name: "Audio Trimmer (MP3 Cutter)",
        description: "Cut MP3, WAV and M4A on a waveform — lossless MP3 trim, no upload.",
      },
      {
        slug: "youtube-thumbnail-downloader",
        name: "YouTube Thumbnail Downloader",
        description: "Grab any YouTube or Shorts thumbnail in full 1280x720 HD.",
      },
    ],
  },
]);

export const categoriesRu: Category[] = withoutStaged([
  {
    slug: "text",
    label: "Текст",
    tagline: "Счётчики слов, конвертеры регистра, кодировщики и текстовые утилиты.",
    heading: "Бесплатные инструменты для текста онлайн — без регистрации",
    title: "Бесплатные текстовые инструменты онлайн — счётчик слов",
    metaDescription:
      "Инструменты для текста: счётчик слов и символов, время чтения вслух, проверка орфографии, смена регистра, сравнение текстов и другое.",
    intro:
      "Инструменты для готового текста: подсчёт слов, знаков и времени выступления, проверка орфографии и грамматики, смена регистра и переносов строк, сортировка, поиск с заменой и сравнение двух версий. В счётчике символов есть таблица лимитов популярных площадок, от SMS до заголовка YouTube.",
    tools: [
      {
        slug: "ai-text-cleaner",
        name: "Очистка текста после ИИ",
        description: "Убрать тире, кривые кавычки и невидимые символы из текста нейросети.",
      },
      {
        slug: "whitespace-remover",
        name: "Удаление лишних пробелов",
        description: "Удаление лишних пробелов, табуляций и пустых строк из текста.",
      },
      {
        slug: "word-counter",
        name: "Счётчик слов",
        description: "Слова, символы, предложения, время чтения.",
      },
      {
        slug: "words-to-minutes-calculator",
        name: "Слова в минуты",
        description: "Сколько минут займёт речь при медленном, среднем и быстром темпе.",
      },
      {
        slug: "character-counter",
        name: "Счётчик символов",
        description: "Подсчёт символов с пробелами и без.",
      },
      {
        slug: "grammar-checker",
        name: "Проверка грамматики",
        description: "Проверка текста на повторы, ошибки a/an и пунктуацию.",
      },
      {
        slug: "text-case-converter",
        name: "Конвертер регистра текста",
        description: "Конвертация текста в ВЕРХНИЙ, нижний, Title, camelCase, snake_case и другие.",
      },
      {
        slug: "plagiarism-checker",
        name: "Сравнение текстов",
        description: "Сравните два текста: общие слова и совпадающие предложения.",
      },
      {
        slug: "spell-checker",
        name: "Проверка орфографии",
        description: "Опечатки, тся/ться, запятые и пробелы: найти и исправить.",
      },
      {
        slug: "lorem-ipsum-generator",
        name: "Генератор Lorem Ipsum",
        description: "Генерация абзацев текста-заполнителя Lorem Ipsum.",
      },
      {
        slug: "text-diff",
        name: "Поиск различий в текстах",
        description: "Сравнение двух текстов и выделение различий.",
      },
      {
        slug: "markdown-to-html",
        name: "Markdown в HTML",
        description: "Мгновенное преобразование Markdown-текста в HTML.",
      },
      {
        slug: "readability-checker",
        name: "Проверка читабельности",
        description: "Оценка читабельности текста по шкале Флеша и уровню школьного класса.",
      },
      {
        slug: "text-reverser",
        name: "Отзеркалить текст",
        description: "Зеркальные буквы, задом наперёд, вверх ногами, слова наоборот и картинка.",
      },
      {
        slug: "word-frequency-counter",
        name: "Частотность слов",
        description: "Счётчик частоты слов: повторы, плотность, водность и тошнота.",
      },
      {
        slug: "text-line-sorter",
        name: "Сортировка строк текста",
        description: "Сортировка строк по алфавиту, длине или числам; удаление дубликатов.",
      },
      {
        slug: "remove-line-breaks",
        name: "Удаление переносов строк",
        description: "Удаление или замена переносов строк с сохранением абзацев.",
      },
      {
        slug: "find-and-replace-text",
        name: "Найти и заменить текст",
        description: "Массовая замена текста с регулярками, целыми словами и учётом регистра.",
      },
      {
        slug: "text-repeater",
        name: "Повторитель текста",
        description: "Повтор слова, фразы или эмодзи X раз с разделителями и нумерацией.",
      },
      {
        slug: "text-to-ascii-art-generator",
        name: "Генератор ASCII-арта из текста",
        description:
          "Большие буквы из символов: семь шрифтов в стиле FIGlet, латиница и кириллица.",
      },
      {
        slug: "fancy-text-generator",
        name: "Генератор красивых шрифтов",
        description:
          "23 стиля Unicode: жирный, пропись, готика, в кружках, капитель — копирование в клик.",
      },
    ],
  },
  {
    slug: "dev",
    label: "Разработчику",
    tagline: "JSON, Base64, URL, DNS и другие утилиты для разработчиков.",
    heading: "Бесплатные инструменты для разработчиков онлайн — JSON, Base64, URL и другое",
    title: "Бесплатные инструменты разработчика — JSON, Base64, URL",
    metaDescription:
      "Инструменты разработчика: форматирование JSON, XML, HTML и SQL, Base64 и URL, хеши, UUID, JWT, генераторы CSS и DNS lookup.",
    intro:
      "Утилиты для повседневной разработки: форматирование и проверка JSON, XML, HTML и SQL; кодирование Base64, URL и HTML-сущностей; хеши, UUID, JWT и cron; генераторы CSS для градиентов, теней, flexbox и grid. Сетевую часть закрывают DNS lookup и приёмник вебхуков.",
    tools: [
      {
        slug: "webhook-tester",
        name: "Тестер вебхуков",
        description: "Уникальный адрес, который принимает и показывает входящие HTTP-вебхуки.",
      },
      {
        slug: "json-formatter",
        name: "Форматировщик JSON",
        description: "Форматирование, валидация и минификация JSON.",
      },
      {
        slug: "url-encoder",
        name: "URL-кодировщик / декодировщик",
        description: "Процентное кодирование и декодирование URL.",
      },
      {
        slug: "base64",
        name: "Base64 кодировщик / декодировщик",
        description: "Кодирование текста в Base64 и обратно.",
      },
      {
        slug: "dns-lookup",
        name: "Проверка DNS-записей",
        description: "Запросы A, AAAA, MX, TXT, CNAME и NS записей.",
      },
      {
        slug: "color-converter",
        name: "Конвертер цветов",
        description: "Конвертация цветов между форматами HEX, RGB, HSL и HSV.",
      },
      {
        slug: "hash-generator",
        name: "Генератор хешей",
        description: "Генерация хешей MD5, SHA-1, SHA-256 и SHA-512 из текста.",
      },
      {
        slug: "uuid-generator",
        name: "Генератор UUID",
        description: "Генерация случайных идентификаторов UUID v4 для разработки и тестирования.",
      },
      {
        slug: "timestamp-converter",
        name: "Конвертер временных меток",
        description: "Конвертация Unix-timestamp в дату и обратно.",
      },
      {
        slug: "css-minifier",
        name: "Минификатор CSS",
        description: "Минификация и сжатие CSS-кода для уменьшения размера файла.",
      },
      {
        slug: "regex-tester",
        name: "Тестер регулярных выражений",
        description: "Проверка регулярных выражений на тестовом тексте с подсветкой совпадений.",
      },
      {
        slug: "number-base-converter",
        name: "Конвертер систем счисления",
        description:
          "Перевод чисел между двоичной, восьмеричной, десятичной и шестнадцатеричной системами.",
      },
      {
        slug: "text-to-binary",
        name: "Текст в двоичный код",
        description: "Перевод текста в двоичный код (UTF-8 или Windows-1251) и обратно.",
      },
      {
        slug: "chmod-calculator",
        name: "Калькулятор chmod",
        description:
          "Перевод прав доступа Unix между числовым (755) и символьным (rwxr-xr-x) форматом.",
      },
      {
        slug: "text-to-hex-converter",
        name: "Конвертер текста в HEX",
        description: "Перевод текста в шестнадцатеричный код и обратно в читаемый текст.",
      },
      {
        slug: "jwt-decoder",
        name: "JWT-декодер",
        description: "Декодирование заголовка, полезной нагрузки и подписи JSON Web Token.",
      },
      {
        slug: "cron-expression-generator",
        name: "Генератор cron-выражений",
        description: "Постройте и объясните cron-расписание с ближайшими запусками.",
      },
      {
        slug: "css-gradient-generator",
        name: "Генератор CSS-градиентов",
        description: "Визуально создавайте линейные и радиальные CSS-градиенты и копируйте код.",
      },
      {
        slug: "html-entity-encoder",
        name: "HTML-сущности: кодирование и декодирование",
        description: "Кодирование и декодирование спецсимволов HTML: &, <, > и кавычек.",
      },
      {
        slug: "image-to-base64",
        name: "Изображение в Base64",
        description: "Преобразуйте изображение в data URI Base64 для HTML, CSS или письма.",
      },
      {
        slug: "xml-formatter",
        name: "Форматировщик XML",
        description: "Отступы, проверка и минификация XML; ошибка со строкой и столбцом.",
      },
      {
        slug: "html-formatter",
        name: "Форматировщик HTML",
        description: "Добавляйте отступы и делайте HTML-разметку читаемой прямо в браузере.",
      },
      {
        slug: "sql-formatter",
        name: "SQL-форматтер",
        description:
          "Форматирование, приведение в порядок и минификация SQL для MySQL, PostgreSQL и SQL Server.",
      },
      {
        slug: "favicon-generator",
        name: "Генератор фавиконов",
        description: "Создание фавиконов из текста или изображения во всех размерах и favicon.ico.",
      },
      {
        slug: "css-box-shadow-generator",
        name: "Генератор CSS-теней",
        description: "Визуальный конструктор box-shadow: смещение, размытие, слои и готовый код.",
      },
      {
        slug: "color-contrast-checker",
        name: "Проверка контрастности цветов",
        description: "Проверка контраста текста и фона по стандартам WCAG AA и AAA.",
      },
      {
        slug: "css-border-radius-generator",
        name: "Генератор border-radius",
        description:
          "Визуальный конструктор скруглённых углов с ползунком на каждый угол и превью.",
      },
      {
        slug: "ip-subnet-calculator",
        name: "Калькулятор подсетей",
        description: "Адрес сети, широковещательный адрес, диапазон хостов и маски по CIDR.",
      },
      {
        slug: "px-to-rem-converter",
        name: "Конвертер PX в REM",
        description: "Пересчёт px, rem и em с настраиваемым корневым размером и таблицей.",
      },
      {
        slug: "color-palette-generator",
        name: "Генератор цветовых палитр",
        description: "Гармоничные палитры из базового цвета с кодами HEX, RGB и HSL.",
      },
      {
        slug: "text-encryption",
        name: "Шифрование текста",
        description: "Шифрование и расшифровка текста паролем по AES-256-GCM.",
      },
      {
        slug: "css-flexbox-generator",
        name: "Генератор Flexbox",
        description: "Визуальная настройка flex-контейнера и элементов, готовые CSS и HTML.",
      },
      {
        slug: "css-grid-generator",
        name: "Генератор CSS Grid",
        description: "Визуальная сборка grid-раскладки: колонки, ряды, отступы и spans.",
      },
      {
        slug: "cubic-bezier-easing-generator",
        name: "Генератор кривых cubic-bezier",
        description: "Кривые плавности для CSS-анимаций с готовым cubic-bezier().",
      },
      {
        slug: "markdown-table-generator",
        name: "Генератор таблиц Markdown",
        description: "Сборка таблиц Markdown в живой сетке и копирование GFM-синтаксиса.",
      },
      {
        slug: "credit-card-validator",
        name: "Проверка номера карты",
        description: "Проверка номера по алгоритму Луна и определение платёжной системы.",
      },
    ],
  },
  {
    slug: "math",
    label: "Математика",
    tagline: "Калькуляторы для геометрии, процентов, финансов и статистики.",
    heading: "Бесплатные математические инструменты онлайн — калькуляторы и многое другое",
    title: "Бесплатные математические калькуляторы онлайн",
    metaDescription:
      "Онлайн-калькуляторы: кредит и ипотека, зарплата, ИМТ и калории, оценки и средний балл, проценты, дроби, даты и время.",
    intro:
      "Калькуляторы для денег, здоровья, учёбы и времени: кредит, ипотека, сложные проценты и зарплата; ИМТ, калории, процент жира и срок родов; оценки и средний балл; дни между датами и отработанные часы. Рядом геометрия, дроби, проценты, статистика и инженерный калькулятор.",
    tools: [
      {
        slug: "triangle-calculator",
        name: "Калькулятор треугольника",
        description: "Стороны, углы и площадь: решение по шагам и чертёж.",
      },
      {
        slug: "percentage-calculator",
        name: "Калькулятор процентов",
        description: "Вычислите процент от числа, изменение в процентах и процентную разность.",
      },
      {
        slug: "bmi-calculator",
        name: "Калькулятор ИМТ",
        description: "Рассчитайте индекс массы тела по росту и весу.",
      },
      {
        slug: "body-fat-calculator",
        name: "Калькулятор процента жира",
        description: "Процент жира по обхватам тела по методу ВМС США.",
      },
      {
        slug: "salary-to-hourly-calculator",
        name: "Калькулятор зарплаты в час",
        description: "Переведите оклад в часовую, дневную, недельную и месячную оплату и обратно.",
      },
      {
        slug: "age-calculator",
        name: "Калькулятор возраста",
        description: "Рассчитайте точный возраст в годах, месяцах и днях по дате рождения.",
      },
      {
        slug: "aspect-ratio-calculator",
        name: "Калькулятор соотношения сторон",
        description: "Найдите эквивалентные размеры при масштабировании прямоугольника.",
      },
      {
        slug: "loan-calculator",
        name: "Кредитный калькулятор",
        description: "Расчёт ежемесячного платежа, переплаты и графика погашения.",
      },
      {
        slug: "tip-calculator",
        name: "Калькулятор чаевых",
        description: "Рассчитайте чаевые, итоговый счёт и долю каждого при разделении.",
      },
      {
        slug: "calorie-calculator",
        name: "Калькулятор калорий",
        description: "Расчёт суточной нормы калорий (TDEE) и BMR по росту, весу и возрасту.",
      },
      {
        slug: "compound-interest-calculator",
        name: "Калькулятор сложных процентов",
        description: "Итоговая сумма, доход и рост вклада по годам с учётом капитализации.",
      },
      {
        slug: "burn-rate-calculator",
        name: "Калькулятор burn rate",
        description: "Gross burn, net burn, запас месяцев runway и дата, когда деньги закончатся.",
      },
      {
        slug: "scientific-calculator",
        name: "Инженерный калькулятор",
        description: "Тригонометрия, логарифмы, степени, корни, факториал и память.",
      },
      {
        slug: "discount-calculator",
        name: "Калькулятор скидок",
        description: "Цена со скидкой, размер скидки, выгода и купоны поверх акции.",
      },
      {
        slug: "statistics-calculator",
        name: "Статистический калькулятор",
        description: "Среднее, медиана, мода, размах, стандартное отклонение и квартили.",
      },
      {
        slug: "gpa-calculator",
        name: "Калькулятор GPA",
        description: "Средний балл по буквенным оценкам и кредитам курсов.",
      },
      {
        slug: "grade-calculator",
        name: "Калькулятор оценок",
        description: "Процент за тест, отметка по выбранной шкале и полная таблица оценивания.",
      },
      {
        slug: "fraction-calculator",
        name: "Калькулятор дробей",
        description: "Сложение, вычитание, умножение и деление дробей с сокращением.",
      },
      {
        slug: "days-between-dates-calculator",
        name: "Калькулятор дней между датами",
        description: "Точное число дней, недель и месяцев между двумя датами.",
      },
      {
        slug: "pace-calculator",
        name: "Калькулятор темпа бега",
        description: "Темп, время финиша или дистанция по двум значениям, с таблицей сплитов.",
      },
      {
        slug: "time-duration-calculator",
        name: "Калькулятор времени между часами",
        description: "Часы и минуты между двумя моментами времени, перерывы и десятичные часы.",
      },
      {
        slug: "time-card-calculator",
        name: "Табель учёта рабочего времени",
        description: "Часы за неделю, сверхурочные ×1,5 и ×2 по ТК РФ, десятичные часы и оплата.",
      },
      {
        slug: "square-footage-calculator",
        name: "Калькулятор площади в м²",
        description: "Площадь комнаты и участка в м², сотках и гектарах плюс расчёт материалов.",
      },
      {
        slug: "mortgage-calculator",
        name: "Ипотечный калькулятор",
        description: "Ежемесячный платёж по ипотеке с налогами, страховкой и взносами ТСЖ.",
      },
      {
        slug: "sales-tax-calculator",
        name: "Калькулятор НДС",
        description:
          "Начислить или выделить НДС 22%, 10%, 5%, 7% и 0%, ставки Беларуси и Казахстана.",
      },
      {
        slug: "sleep-calculator",
        name: "Калькулятор сна",
        description: "Когда лечь и когда встать — расчёт по 90-минутным циклам сна.",
      },
      {
        slug: "pregnancy-due-date-calculator",
        name: "Калькулятор даты родов",
        description:
          "Дата родов по месячным, зачатию, переносу при ЭКО или УЗИ — со сроком и триместром.",
      },
      {
        slug: "ovulation-calculator",
        name: "Калькулятор овуляции",
        description:
          "Фертильное окно, дата овуляции и даты следующих месячных по дате начала и длине цикла.",
      },
    ],
  },
  {
    slug: "image",
    label: "Изображения",
    tagline: "Конвертирование, изменение размера и редактирование изображений в браузере.",
    heading: "Бесплатные инструменты для изображений онлайн — конвертер и другое",
    title: "Бесплатные инструменты для изображений онлайн | belun.app",
    metaDescription:
      "Инструменты для изображений: конвертация JPG, PNG, WebP и HEIC, размер, обрезка, поворот, сжатие, удаление EXIF, водяной знак, OCR.",
    intro:
      "Инструменты для фото и графики: конвертация JPG, PNG, WebP и HEIC; изменение размера, обрезка, поворот и сжатие; удаление EXIF с геометкой перед публикацией; водяной знак; склейка нескольких снимков в один и распознавание текста со скриншота.",
    tools: [
      {
        slug: "image-converter",
        name: "Конвертер изображений",
        description: "Конвертация изображений между JPG, PNG и WebP.",
      },
      {
        slug: "image-resizer",
        name: "Изменение размера изображений",
        description: "Изменение размера изображений до точных пикселей в браузере.",
      },
      {
        slug: "image-cropper",
        name: "Обрезка изображений",
        description:
          "Обрезка изображений по рамке или фиксированному соотношению сторон в браузере.",
      },
      {
        slug: "rotate-flip-image",
        name: "Поворот и отражение изображений",
        description: "Поворот фото на 90°, 180° или любой угол и зеркальное отражение в браузере.",
      },
      {
        slug: "heic-to-jpg-converter",
        name: "Конвертер HEIC в JPG",
        description: "Конвертация фото HEIC с iPhone в JPG, PNG или WebP партиями.",
      },
      {
        slug: "image-compressor",
        name: "Сжатие изображений",
        description: "Сжатие JPG, PNG и WebP с настраиваемым ползунком качества.",
      },
      {
        slug: "exif-metadata-remover",
        name: "Удаление EXIF-метаданных",
        description: "Удаление EXIF и GPS-координат из фото без потери качества, в браузере.",
      },
      {
        slug: "image-color-picker",
        name: "Пипетка для изображений",
        description: "HEX, RGB, OKLCH и имя CSS любого пикселя или среднего по области 5×5.",
      },
      {
        slug: "online-signature",
        name: "Подпись онлайн",
        description: "Нарисуйте подпись и скачайте её в PNG с прозрачным фоном или в SVG.",
      },
      {
        slug: "meme-generator",
        name: "Генератор мемов",
        description: "Надписи сверху и снизу на любой картинке и скачивание в PNG.",
      },
      {
        slug: "image-watermark-tool",
        name: "Водяной знак на фото",
        description: "Текстовый или логотип-водяной знак на фото, по одному или пачкой.",
      },
      {
        slug: "image-to-text-ocr",
        name: "Картинка в текст (OCR)",
        description: "Распознавание текста с фото, скриншотов и сканов на 34 языках.",
      },
      {
        slug: "merge-images",
        name: "Объединение изображений",
        description: "Склейка двух и более фото в ряд, друг под другом или сеткой.",
      },
    ],
  },
  {
    slug: "utility",
    label: "Утилиты",
    tagline: "Генераторы паролей, QR-коды и другие повседневные инструменты.",
    heading: "Бесплатные утилиты онлайн — генератор паролей и другое",
    title: "Бесплатные утилиты онлайн — генератор паролей и другое | belun.app",
    metaDescription:
      "Утилиты на каждый день: генератор паролей и QR-кодов, секундомер, таймер Помодоро, жеребьёвка, часовые пояса, озвучка текста, мой IP.",
    intro:
      "Помощники на каждый день: генераторы паролей и QR-кодов, секундомер и таймер Помодоро, случайный выбор имени, числа, монетки, кубика или сектора колеса, перевод времени между поясами, озвучка и диктовка текста, а ещё проверка IP-адреса, местоположения, разрешения экрана и скорости печати.",
    tools: [
      {
        slug: "random-password-generator",
        name: "Генератор паролей",
        description: "Генерация надёжных случайных паролей с настройкой длины и наборов символов.",
      },
      {
        slug: "password-strength-checker",
        name: "Проверка надёжности пароля",
        description:
          "Оценка надёжности пароля по энтропии и времени взлома — полностью в браузере.",
      },
      {
        slug: "qr-code-generator",
        name: "Генератор QR-кодов",
        description: "Создание QR-кодов из любого URL или текста в браузере.",
      },
      {
        slug: "random-number-generator",
        name: "Генератор случайных чисел",
        description: "Генерация случайных чисел в заданном диапазоне с режимом без повторов.",
      },
      {
        slug: "stopwatch-timer",
        name: "Секундомер / таймер",
        description: "Секундомер с кругами, темпом и сигналом, таймер со звуком, полный экран.",
      },
      {
        slug: "ip-address-lookup",
        name: "Поиск по IP-адресу",
        description: "Любой IP или домен: страна, город, провайдер, ASN и часовой пояс.",
      },
      {
        slug: "what-is-my-ip",
        name: "Какой у меня IP",
        description:
          "Мгновенно узнайте свой публичный IP-адрес — с городом, страной и провайдером.",
      },
      {
        slug: "my-location",
        name: "Моё местоположение",
        description: "Узнайте координаты GPS и сырой ответ браузерной геолокации.",
      },
      {
        slug: "what-is-my-user-agent",
        name: "Какой у меня User Agent",
        description:
          "Узнайте свой user agent и что значит каждая часть; разберите любую строку или лог.",
      },
      {
        slug: "what-is-my-screen-resolution",
        name: "Какое у меня разрешение экрана",
        description:
          "Разрешение в реальных пикселях, соотношение сторон, частота, диагональ и размер окна.",
      },
      {
        slug: "online-notepad",
        name: "Онлайн-блокнот",
        description: "Заметки без отвлечений с автосохранением в браузере и счётчиком слов.",
      },
      {
        slug: "random-name-picker",
        name: "Случайный выбор имени",
        description:
          "Честный розыгрыш победителей из списка или Тайный Санта со ссылкой каждому участнику.",
      },
      {
        slug: "spin-the-wheel",
        name: "Колесо фортуны",
        description: "Своё колесо с шансами в процентах, режимом на вылет и кодом для сайта.",
      },
      {
        slug: "coin-flip",
        name: "Орёл или решка",
        description: "Подбросьте виртуальную монету: честные 50/50, история и статистика.",
      },
      {
        slug: "dice-roller",
        name: "Бросок кубиков",
        description: "Виртуальные кубики от d4 до d20: честные броски, суммы и история.",
      },
      {
        slug: "timezone-converter",
        name: "Конвертер часовых поясов",
        description:
          "Сравнивайте текущее время в разных часовых поясах и конвертируйте между ними.",
      },
      {
        slug: "text-to-speech",
        name: "Синтез речи из текста",
        description: "Озвучьте любой текст голосами, встроенными в браузер.",
      },
      {
        slug: "speech-to-text",
        name: "Речь в текст",
        description: "Говорите в микрофон и получайте текст сразу — 20 языков.",
      },
      {
        slug: "pomodoro-timer",
        name: "Таймер Помодоро",
        description: "Таймер работы и отдыха со списком задач, временем окончания и планом дня.",
      },
      {
        slug: "barcode-generator",
        name: "Генератор штрихкодов",
        description:
          "Штрихкоды Code 128, EAN-13, GS1-128 и ещё 11 форматов: SVG, PNG, PDF, этикетки, чтение с фото.",
      },
      {
        slug: "word-cloud-generator",
        name: "Генератор облака слов",
        description: "Превратите любой текст в скачиваемое облако слов.",
      },
      {
        slug: "typing-speed-test",
        name: "Тест скорости печати",
        description: "WPM (ВПМ) и знаки в минуту, разбор ошибок, слабые буквы и рекорды.",
      },
      {
        slug: "click-speed-test",
        name: "Тест скорости клика",
        description: "Замер кликов в секунду за 1–60 секунд с сохранением рекорда.",
      },
      {
        slug: "emoji-picker",
        name: "Эмодзи",
        description: "Поиск по 780 эмодзи, выбор тона кожи и копирование в один клик.",
      },
      {
        slug: "chess-clock",
        name: "Шахматные часы",
        description: "Шахматные часы для игры за доской: Фишер, Бронштейн, задержка, этапы и фора.",
      },
    ],
  },
  {
    slug: "convert",
    label: "Конвертеры",
    tagline: "Конвертеры единиц длины, веса, температуры, объёма и другие.",
    heading: "Бесплатные конвертеры онлайн — конвертер единиц и другое",
    title: "Бесплатные конвертеры онлайн — конвертер единиц и другое | belun.app",
    metaDescription:
      "Конвертеры: единицы измерения, валюты, римские цифры, сумма прописью, азбука Морзе, а также JSON, CSV, YAML, HTML и Markdown.",
    intro:
      "Конвертеры для величин и данных: длина, масса, температура и объём; валюты по дневному курсу; римские цифры; числа и суммы прописью для договоров и платёжек; азбука Морзе; форматы данных JSON, CSV, YAML, HTML и Markdown.",
    tools: [
      {
        slug: "base64-to-image",
        name: "Base64 в изображение",
        description: "Декодирование строки Base64 или data URI обратно в картинку.",
      },
      {
        slug: "unit-converter",
        name: "Конвертер единиц",
        description: "Конвертация единиц длины, веса, температуры и объёма.",
      },
      {
        slug: "html-to-markdown",
        name: "HTML в Markdown",
        description: "Преобразование HTML-разметки в чистый Markdown мгновенно.",
      },
      {
        slug: "json-to-csv-converter",
        name: "Конвертер JSON в CSV",
        description: "Преобразование массивов JSON в CSV для импорта в таблицы.",
      },
      {
        slug: "svg-to-png-converter",
        name: "Конвертер SVG в PNG",
        description: "Преобразование векторных SVG в чёткие PNG прямо в браузере.",
      },
      {
        slug: "csv-to-json-converter",
        name: "Конвертер CSV в JSON",
        description: "Преобразование CSV-текста или файла в чистый массив JSON.",
      },
      {
        slug: "morse-code-translator",
        name: "Переводчик азбуки Морзе",
        description: "Перевод текста в азбуку Морзе и обратно, со звуком.",
      },
      {
        slug: "url-slug-generator",
        name: "Генератор URL-слагов",
        description: "Превращает любой текст в аккуратный URL-слаг с транслитерацией кириллицы.",
      },
      {
        slug: "roman-numeral-converter",
        name: "Конвертер римских цифр",
        description: "Перевод чисел в римские цифры и обратно, от 1 до 3999.",
      },
      {
        slug: "image-to-pdf",
        name: "Изображения в PDF",
        description: "Объединение JPG, PNG и WebP в один PDF-файл без загрузки на сервер.",
      },
      {
        slug: "json-to-yaml-converter",
        name: "Конвертер JSON в YAML",
        description: "Преобразование JSON в YAML и обратно, с валидацией.",
      },
      {
        slug: "number-to-words-converter",
        name: "Число прописью",
        description: "Сумма прописью с копейками и НДС, в любом падеже; слова обратно в цифры.",
      },
      {
        slug: "currency-converter",
        name: "Конвертер валют",
        description: "Конвертация 160+ мировых валют по ежедневно обновляемым курсам.",
      },
    ],
  },
  {
    slug: "file",
    label: "Файлы",
    tagline: "Объединяйте и меняйте документы, не загружая их ни на какой сервер.",
    heading: "Бесплатные файловые инструменты — объединение PDF в браузере",
    title: "Файловые инструменты онлайн — объединить PDF | belun.app",
    metaDescription:
      "Файловые инструменты: объединить PDF в один файл, составить счёт в PDF и проверить контрольную сумму файла MD5, SHA-1 или SHA-256.",
    intro:
      "Три инструмента для файлов: объединение нескольких PDF в один документ, счёт в PDF из списка позиций с налогом и скидкой и проверка скачанного файла по контрольной сумме MD5, SHA-1 или SHA-256. Разделение, сжатие и конвертация PDF собраны в разделе PDF, ссылки ниже.",
    tools: [
      {
        slug: "pdf-merger",
        name: "Объединение PDF",
        description: "Склейте несколько PDF в один файл без загрузки на сервер.",
      },
      {
        slug: "invoice-generator",
        name: "Генератор счетов",
        description: "PDF-счёт с позициями, налогом и скидкой — без регистрации.",
      },
      {
        slug: "file-hash-checker",
        name: "Проверка хеша файла",
        description: "Считайте MD5, SHA-1 и SHA-256 файла и сверьте контрольную сумму.",
      },
    ],
  },
  {
    slug: "pdf",
    label: "PDF",
    tagline: "Конвертируйте, разделяйте и преобразуйте PDF-файлы прямо в браузере.",
    heading: "Бесплатные PDF-инструменты онлайн — конвертация и редактирование в браузере",
    title: "Бесплатные PDF-инструменты онлайн — PDF в Word и другое | belun.app",
    metaDescription:
      "PDF-инструменты: PDF в Word и обратно, PDF в JPG, разделить, удалить и повернуть страницы, нумерация, подпись, сжатие PDF.",
    intro:
      "Инструменты для PDF: конвертация в Word и обратно, страницы в JPG или PNG, разделение файла, удаление, перестановка и поворот страниц, нумерация, подпись и уменьшение размера за счёт пересжатия картинок. Объединение PDF и сборка PDF из фотографий — в списке под основной сеткой.",
    tools: [
      {
        slug: "pdf-to-word-converter",
        name: "PDF в Word",
        description:
          "Конвертируйте PDF в редактируемые документы Word (.docx) без загрузки на сервер.",
      },
      {
        slug: "pdf-splitter",
        name: "Разделение PDF",
        description: "Разделите PDF на отдельные файлы или извлеките страницы, без загрузки.",
      },
      {
        slug: "delete-pages-from-pdf",
        name: "Удаление страниц из PDF",
        description: "Удалите выбранные страницы или диапазоны из PDF и скачайте остальное.",
      },
      {
        slug: "reorder-pdf-pages",
        name: "Изменение порядка страниц PDF",
        description:
          "Переставьте страницы PDF перетаскиванием миниатюр или списком порядка, без загрузки.",
      },
      {
        slug: "add-page-numbers-to-pdf",
        name: "Нумерация страниц PDF",
        description: "Проставьте номера страниц в PDF: позиция, формат, шрифт и стартовый номер.",
      },
      {
        slug: "sign-pdf",
        name: "Подписать PDF",
        description:
          "Нарисуйте или наберите подпись и перетащите её на любую страницу, без загрузки.",
      },
      {
        slug: "pdf-page-rotator",
        name: "Поворот страниц PDF",
        description: "Поверните страницы или весь PDF на 90°, 180° или 270°, без загрузки.",
      },
      {
        slug: "compress-pdf",
        name: "Сжатие PDF",
        description: "Уменьшите PDF, пересжав встроенные изображения, без загрузки.",
      },
      {
        slug: "word-to-pdf-converter",
        name: "Word в PDF",
        description: "Документы Word (.docx) в PDF с таблицами и выделяемым текстом.",
      },
      {
        slug: "pdf-to-jpg-converter",
        name: "PDF в JPG",
        description: "Превратите страницы PDF в изображения JPG или PNG до 300 DPI, без загрузки.",
      },
    ],
  },
  {
    slug: "seo",
    label: "SEO",
    tagline: "Мета-теги, предпросмотр и другие помощники для поисковой оптимизации.",
    heading: "Бесплатные SEO-инструменты онлайн — мета-теги и не только",
    title: "Бесплатные SEO-инструменты онлайн — генератор мета-тегов | belun.app",
    metaDescription:
      "SEO-инструменты: генератор мета-тегов, предпросмотр сниппета Google, конструктор UTM-меток, генераторы robots.txt и sitemap.xml.",
    intro:
      "Инструменты для SEO страницы: title и description с предпросмотром сниппета и предупреждением об обрезке по ширине в пикселях, теги Open Graph и Twitter Card, UTM-метки для рекламных ссылок, генераторы robots.txt и sitemap.xml, плотность ключевых слов.",
    tools: [
      {
        slug: "meta-tag-generator",
        name: "Генератор мета-тегов",
        description: "Генерация SEO, Open Graph и Twitter Card мета-тегов с предпросмотром.",
      },
      {
        slug: "utm-campaign-url-builder",
        name: "Генератор UTM-меток",
        description: "Создание ссылок с UTM-метками для Google Analytics и Яндекс Метрики.",
      },
      {
        slug: "robots-txt-generator",
        name: "Генератор robots.txt",
        description: "Соберите robots.txt с правилами Allow/Disallow и блокировкой ИИ-краулеров.",
      },
      {
        slug: "keyword-density-checker",
        name: "Плотность ключевых слов",
        description: "Анализ частоты слов и фраз из одного, двух и трёх слов с процентами.",
      },
      {
        slug: "serp-snippet-preview",
        name: "Предпросмотр сниппета",
        description: "Как страница выглядит в выдаче: ширина в пикселях и обрезка текста.",
      },
      {
        slug: "xml-sitemap-generator",
        name: "Генератор XML-карты сайта",
        description:
          "Соберите sitemap.xml из списка URL, CSV или папки сайта, проверьте старый файл.",
      },
    ],
  },
  {
    slug: "system",
    label: "Система",
    tagline: "Проверка микрофона, веб-камеры и другого оборудования прямо в браузере.",
    heading: "Проверка оборудования онлайн — микрофон, камера и не только",
    title: "Системные инструменты онлайн — проверка микрофона и камеры | belun.app",
    metaDescription:
      "Проверка оборудования онлайн: тест микрофона, веб-камеры и клавиатуры, проверка геймпада на дрифт стиков и тест битых пикселей.",
    intro:
      "Проверки устройств компьютера или телефона: уровень и запись микрофона, разрешение и частота кадров веб-камеры, каждая клавиша клавиатуры, кнопки и дрифт стиков геймпада, полноэкранная смена цветов для поиска битых пикселей. Каждый тест работает через стандартные API браузера после выдачи разрешения.",
    tools: [
      {
        slug: "microphone-test",
        name: "Проверка микрофона",
        description:
          "Громкость, запись с прослушиванием, слышать себя и проверка качества за 10 секунд.",
      },
      {
        slug: "webcam-test",
        name: "Проверка веб-камеры",
        description: "Живой предпросмотр камеры, разрешение, частота кадров и снимок.",
      },
      {
        slug: "keyboard-tester",
        name: "Тест клавиатуры",
        description: "Подсветка нажатых клавиш на схеме — ищем мёртвые и залипшие.",
      },
      {
        slug: "gamepad-tester",
        name: "Тест геймпада",
        description: "Кнопки, триггеры и стики в реальном времени плюс проверка дрифта.",
      },
      {
        slug: "dead-pixel-test",
        name: "Тест битых пикселей",
        description: "Заливка экрана цветами по очереди — видно мёртвые и залипшие пиксели.",
      },
    ],
  },
  {
    slug: "media",
    label: "Медиа",
    tagline: "Отсчёт темпа, запись и обработка звука и видео прямо в браузере.",
    heading: "Медиаинструменты онлайн — метроном и запись звука в браузере",
    title: "Медиаинструменты — метроном и диктофон онлайн | belun.app",
    metaDescription:
      "Медиаинструменты: метроном с тап-темпом, генератор тона, диктофон с экспортом в WAV, запись экрана, обрезка MP3, обложки YouTube.",
    intro:
      "Инструменты для звука и видео: метроном от 30 до 250 BPM с тап-темпом, генератор тона для проверки звука и настройки, диктофон с экспортом в WAV, запись экрана, обрезка MP3 без перекодирования и загрузка обложек YouTube в полном размере.",
    tools: [
      {
        slug: "online-metronome",
        name: "Метроном онлайн",
        description: "Клик с тап-темпом, размерами, дроблением и акцентом на любой доле.",
      },
      {
        slug: "online-tone-generator",
        name: "Генератор звука онлайн",
        description: "Любая частота от 1 Гц до 20 кГц: синус, квадрат, пила, треугольник.",
      },
      {
        slug: "voice-recorder",
        name: "Диктофон онлайн",
        description: "Запись с микрофона с живой осциллограммой и скачиванием в WebM или WAV.",
      },
      {
        slug: "screen-recorder",
        name: "Запись экрана",
        description: "Запись экрана, окна или вкладки со звуком и скачивание файла WebM.",
      },
      {
        slug: "audio-trimmer",
        name: "Обрезка аудио (обрезать MP3)",
        description:
          "Резжем MP3, WAV и M4A по осциллограмме — MP3 без перекодирования и без загрузки на сервер.",
      },
      {
        slug: "youtube-thumbnail-downloader",
        name: "Скачать обложку видео с YouTube",
        description: "Превью любого видео и Shorts в полном размере 1280x720.",
      },
    ],
  },
]);
