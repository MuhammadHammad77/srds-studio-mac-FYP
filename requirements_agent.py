import re


PREFIX = re.compile(
    r"^(?:please\s+|we need to\s+|we want to\s+|(?:the\s+)?(?:app|system)\s+(?:must|should|shall)\s+)",
    re.IGNORECASE,
)
CLAUSE = re.compile(
    r"(?<=[.!?])\s+|[\n;]+|\s+(?:and|also)\s+(?=(?:let|allow|track|record|show|display|send|notify|enable|manage|prevent|export|support|require)\b)",
    re.IGNORECASE,
)
VAGUE = re.compile(
    r"\b(?:as needed|when appropriate|user.friendly|sometimes|if possible|quickly|soon|reasonable|etc\.?|low[- ]stock|stock is low|last.minute)\b",
    re.IGNORECASE,
)
SPECIFIC = re.compile(r"\b\d+(?:\.\d+)?\s*(?:hours?|days?|minutes?|units?|items?|%)\b", re.IGNORECASE)
CONTEXT = re.compile(
    r"^(?:build|create|make|design|develop|i (?:need|want)|we (?:need|want))\b.*\b(?:app|application|system|tool|platform)\b",
    re.IGNORECASE,
)
KEEP_ASSUMPTION = "Leave this as an assumption for now."


def clarification_question(text, phrase):
    term = re.sub(r"[^a-z]+", " ", phrase.casefold()).strip()
    if term == "low stock" or term == "stock is low":
        if re.search(r"\b(?:notify|alert)\b", text, re.I):
            return "At what quantity should the app alert staff?"
        return "At what quantity should the app show a low-stock warning?"
    if term == "last minute":
        if re.search(r"\b(?:cancel|reschedul)\w*\b", text, re.I):
            return "How many hours before the appointment can someone still cancel or reschedule?"
        return "How much notice should the app give before this happens?"
    if term in {"as needed", "when appropriate", "sometimes"}:
        return "When should the app do this?"
    if term == "user friendly":
        return "What should the app make easier for people to do?"
    if term == "if possible":
        return "Should the app do this whenever it can, or skip it?"
    if term == "quickly":
        return "How soon should the app do this?"
    if term == "soon":
        return "By when should the app do this?"
    if term == "reasonable":
        return "What limit should the app use?"
    if term == "etc":
        return "What else should the app include?"
    return f'What should “{phrase}” mean for your app?'


def normalize(text):
    text = re.sub(r"^\s*(?:[-*•]+|\d+[.)])\s*", "", text).strip(" .")
    text = PREFIX.sub("", text).strip()
    return text[:1].upper() + text[1:] + "." if text else ""


def category(text):
    if re.search(r"\b(?:permission|roles?|sign in|log in|access|admin.only)\b", text, re.I):
        return "access"
    if re.search(r"\b(?:limit|policy|before|after|only|require|prevent|below)\b", text, re.I):
        return "policy"
    if re.search(r"\b(?:track|record|store|save|inventory|stock|data)\b", text, re.I):
        return "data"
    return "functional"


def candidate(key, text):
    ambiguous = VAGUE.search(text)
    if ambiguous and SPECIFIC.search(text):
        ambiguous = None
    return {
        "key": key,
        "text": text,
        "category": category(text),
        "ambiguous": bool(ambiguous),
        "question": clarification_question(text, ambiguous.group()) if ambiguous else None,
        "options": [
            KEEP_ASSUMPTION,
            "Remove this requirement.",
        ] if ambiguous else [],
    }


class LocalRequirements:
    """Extract and classify requirements with local rules and inspectable ambiguity checks."""

    def suggest(self, kind, brief):
        rules = {
            "booking": [
                (r"appointment|book|reserv", r"approv|reject", "Let staff approve or reject appointment requests."),
                (r"appointment|book|reserv", r"cancel|reschedul", "Let patients cancel or reschedule appointments."),
                (r"slot|schedul|availab", r"overlap|double.book|conflict", "Prevent overlapping appointments for the same time slot."),
                (r"appointment|book|reserv", r"status|pending", "Show patients whether an appointment request is pending, confirmed, or declined."),
            ],
            "inventory": [
                (r"stock|inventor", r"movement|adjust|receive", "Record increases and decreases in stock by product."),
                (r"stock|inventor", r"negative|below zero", "Prevent stock adjustments that would take the available quantity below zero."),
                (r"product|sku", r"unique|duplicate", "Require a unique SKU for each product."),
                (r"stock|inventor", r"histor|audit", "Show the date, quantity, and reason for each stock adjustment."),
            ],
        }
        return [text for trigger, covered, text in rules[kind]
                if re.search(trigger, brief, re.I) and not re.search(covered, brief, re.I)]

    def assess(self, kind, brief, previous=None, answer=None):
        if previous is not None:
            if answer == "Remove this requirement.":
                return [{"omit": True}]
            if answer == KEEP_ASSUMPTION:
                return [{**candidate(previous["key"], previous["text"]), "assume": True}]
            clarified = candidate(previous["key"], normalize(answer))
            return [{**clarified, "category": previous["category"],
                     "text": previous["text"] + " Clarification: " + clarified["text"]}]

        clauses = list(dict.fromkeys(normalize(part) for part in CLAUSE.split(brief)))
        requirements = [text for text in clauses if text and not CONTEXT.match(text)]
        if not requirements:
            requirements = [text for text in clauses if text]
        return [candidate(f"requirement_{index}", text) for index, text in enumerate(requirements[:20], 1)]
