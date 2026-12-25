"""
IESA AI Vector Store & Semantic Retrieval Engine (Self-Hosted Free Engine)

TF-IDF + N-gram cosine similarity search over the canonical, up-to-date
IESAUI platform knowledge base and student handbook passages.
"""

import math
import re
from typing import List, Dict, Any

STOP_WORDS = {
    "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "aren't",
    "as", "at", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by",
    "can", "could", "did", "do", "does", "doing", "down", "during", "each", "few", "for", "from", "further",
    "had", "has", "have", "having", "he", "her", "here", "hers", "herself", "him", "himself", "his", "how",
    "i", "if", "in", "into", "is", "it", "its", "itself", "just", "me", "more", "most", "my", "myself",
    "no", "nor", "not", "of", "off", "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out",
    "over", "own", "same", "she", "should", "so", "some", "such", "than", "that", "the", "their", "theirs",
    "them", "themselves", "then", "there", "these", "they", "this", "those", "through", "to", "too", "under",
    "until", "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom",
    "why", "will", "with", "you", "your", "yours", "yourself", "yourselves"
}

# Canonical IESAUI Knowledgebase Corpus (kept 1:1 with IESA_KNOWLEDGE in iesa_ai.py)
CORPUS_DOCUMENTS = [
    {
        "id": "kb_overview",
        "title": "IESA Overview & Executive Leadership",
        "category": "leadership",
        "text": """IESA (Industrial Engineering Students' Association) is the official departmental student body for Industrial and Production Engineering (IPE) at the University of Ibadan (UI), Faculty of Technology.
Executive offices include President, Vice President, General Secretary, Assistant General Secretary, Financial Secretary, Treasurer, Public Relations Officer (PRO), Director of Welfare, Director of Socials, Director of Sports, and Sports Secretary.
Every level (100L to 500L) has elected Class Representatives who manage lecture announcements, venues, and timetable updates.
View current EXCOs, committees, and class reps at [Teams & EXCO](/dashboard/teams) or message them directly via [Messages](/dashboard/messages)."""
    },
    {
        "id": "kb_dues_payments",
        "title": "Payments, Multi-Session Basic Dues & Receipts",
        "category": "payments",
        "text": """All official departmental payments (Basic Dues, Event Fees, Merch, Workshops) are handled in [Payments & Dues](/dashboard/payments).
By default, the page shows the current active academic session. If you missed paying Basic Dues for a previous session (e.g., 2024/2025, 2023/2024, 2022/2023, or 2021/2022), use the Academic Session selector inside [Payments & Dues](/dashboard/payments) to pick that past session and clear its Basic Dues.
You can pay either via online checkout (card, transfer, USSD) or by submitting a Direct Bank Transfer proof with your receipt screenshot/PDF for Treasurer verification.
Every receipt is stamped specifically with the academic session of the due you paid. View, print, download PDFs, or resend receipts by email inside [Payment History](/dashboard/payments?tab=history)."""
    },
    {
        "id": "kb_iepod",
        "title": "IEPOD - IESA Professional Development",
        "category": "iepod",
        "text": """IEPOD stands for IESA Professional Development, the department's structured career and innovation program.
It runs in three phases: Stimulate the Mind -> Carve Your Niche -> Pitch Your Process.
Core features include session registration (pending/approved/rejected), society commitment, niche audit, team creation and joining, iterative submissions, quizzes/challenges, and the points leaderboard.
Explore it at [IEPOD Hub](/dashboard/iepod), [Niche Audit](/dashboard/iepod/niche-audit), [IEPOD Quizzes](/dashboard/iepod/quizzes), and [IEPOD Team](/dashboard/iepod/team)."""
    },
    {
        "id": "kb_timp",
        "title": "TIMP - The IESA Mentoring Project",
        "category": "timp",
        "text": """TIMP stands for The IESA Mentoring Project. It pairs junior students with senior peer mentors for structured academic and career guidance.
TIMP applications are for mentors only — 100L students are in the mentee pool and do not apply as mentors; they are paired by TIMP leads.
Mentor eligibility is controlled by session settings and level rules.
Students view their pairing status, mentor/mentee details, and weekly feedback inside [TIMP Mentoring](/dashboard/timp)."""
    },
    {
        "id": "kb_alumni_bridge",
        "title": "Alumni Bridge, SIWES/Job Opportunities & Mentorship",
        "category": "alumni",
        "text": """Students connect with verified UI IPE graduates through [Alumni Bridge](/dashboard/alumni).
Inside Alumni Bridge, students can browse alumni profiles by industry/role, send mentorship or career chat requests, view SIWES/internship/graduate job openings posted by alumni, and express interest or request referrals.
After a connection request is accepted, you can chat in real time inside [Messages](/dashboard/messages) or the floating chat dock.
Graduates manage their own portal at [Alumni Portal](/alumni/dashboard), and anyone can view the public showcase at [Alumni Network](/alumni-network)."""
    },
    {
        "id": "kb_growth_cgpa",
        "title": "Growth Hub (9 Productivity Tools) & UI CGPA Scale",
        "category": "academic",
        "text": """The [Growth Hub](/dashboard/growth) includes 9 synced student productivity tools:
[CGPA Calculator](/dashboard/growth/cgpa), [Habits Tracker](/dashboard/growth/habits), [Weekly Journal](/dashboard/growth/journal), [Flashcards](/dashboard/growth/flashcards), [Study Groups](/dashboard/growth/study-groups), [Focus Timer](/dashboard/growth/timer), [Weekly Planner](/dashboard/growth/planner), [Courses](/dashboard/growth/courses), and [Goal Setter](/dashboard/growth/goals).
University of Ibadan 5.0 Grading Scale: A (70-100 = 5), B (60-69 = 4), C (50-59 = 3), D (45-49 = 2), E (40-44 = 1), F (0-39 = 0). The calculator also supports the 4.0 US scale and NUC degree classifications (First Class 4.50-5.00, 2nd Class Upper 3.50-4.49, 2nd Class Lower 2.40-3.49, Third Class 1.50-2.39)."""
    },
    {
        "id": "kb_timetable_calendar",
        "title": "Timetable, Academic Calendar, SWEP, SIWES & IT",
        "category": "schedule",
        "text": """View daily lectures, venues, lecturer details, live class status, and export your schedule (.ics or PDF) at [Timetable](/dashboard/timetable).
Check semester dates, lecture periods, exam dates, and official holidays on the [Academic Calendar](/dashboard/timetable?tab=calendar).
Class reminders only run during active lecture periods according to the academic calendar.
Industrial work experience: 200L SWEP (6-8 weeks after 2nd Semester), 300L SIWES (3 months after 2nd Semester), 400L Industrial Training / IT (6 months starting at the beginning of 2nd Semester — 400L students are off-campus with no regular lectures during 2nd Semester)."""
    },
    {
        "id": "kb_vault_resources",
        "title": "Academic Vault (Past Questions, Notes & Tutorials)",
        "category": "resources",
        "text": """The [Academic Vault](/dashboard/resources) is the central digital library for UI IPE students.
Browse and download past examination questions, lecture slides, study notes, recommended textbooks, and curated YouTube tutorials filtered by level (100L-500L) and course code.
Materials are uploaded and approved by EXCO/academics admins so students always get clean, verified files."""
    },
    {
        "id": "kb_events_announcements",
        "title": "Events, QR Passes & Announcements",
        "category": "community",
        "text": """Explore upcoming departmental events, dinners, workshops, and conferences at [Events](/dashboard/events), RSVP, add events to your calendar (.ics), and access your QR entry passes via [My Event Pass](/dashboard/ticket).
Read official notices, deadlines, and level-specific broadcasts at [Announcements](/dashboard/announcements).
Public visitors can also browse [Public Events](/events) and [IESA Press Blog](/blog)."""
    },
    {
        "id": "kb_press_teams_apps",
        "title": "IESA Press, Team Applications, Cohort & Freshers",
        "category": "community",
        "text": """Read departmental journalism and student articles at [IESA Press](/dashboard/press), or pitch/submit your own story at [Write for Press](/dashboard/press/write).
Apply to join IESA teams, committees, Press, or hubs and track your application status at [Unit Applications](/dashboard/applications).
100L newcomers get an orientation checklist and essentials inside [Freshers Hub](/dashboard/freshers).
Check level-specific polls and deadlines at [Cohort Portal](/dashboard/cohort)."""
    },
    {
        "id": "kb_messages_profile_settings",
        "title": "Direct Messages, Profile & Notification Settings",
        "category": "account",
        "text": """Chat privately with peers, alumni connections, and team members at [Messages](/dashboard/messages) or through the floating chat dock.
Update your name, matric number, profile photo (updates instantly in the navbar), and password at [Profile](/dashboard/profile).
Manage email, in-app, and push notification preferences by category at [Settings](/dashboard/settings).
Note: The past session Archive page has been temporarily retired; past Basic Dues are paid directly inside [Payments & Dues](/dashboard/payments)."""
    },
    {
        "id": "kb_placements_directory",
        "title": "IT & SIWES Placement Directory (300L & 400L Reference Guide)",
        "category": "placements",
        "text": """The [IT & SIWES Directory](/dashboard/placements) (also publicly browsable at [Public IT Directory](/placements)) is the department's searchable reference guide of companies where past UI IPE students completed their 400L Industrial Training (IT), 300L SIWES, and 200L SWEP.
Filter by state, area/city, specialization (Manufacturing, FMCG, Supply Chain, Oil & Gas, Quality Control, Tech/Data, etc.), or program type. Duplicate company names are grouped together with past student counts and subtle verified alumni cross-links.
It is strictly a reference guide — a listing does not guarantee current openings. Senior contact details are strictly opt-in and only visible to signed-in students.
400L/500L students and alumni can also submit their own placement experience right from the page to help younger cohorts."""
    },
    {
        "id": "kb_navigation_map",
        "title": "Complete Platform Navigation Guide & Role Portals",
        "category": "navigation",
        "text": """Quick links across the Student Portal:
Home: [Dashboard](/dashboard) | Dues & Receipts: [Payments & Dues](/dashboard/payments) | Schedule: [Timetable](/dashboard/timetable) | Calendar: [Academic Calendar](/dashboard/timetable?tab=calendar) | Past Questions & Notes: [Academic Vault](/dashboard/resources) | IT & SIWES Places: [IT & SIWES Directory](/dashboard/placements) | Notices: [Announcements](/dashboard/announcements) | Events: [Events](/dashboard/events) | DMs: [Messages](/dashboard/messages) | Alumni: [Alumni Bridge](/dashboard/alumni) | Growth: [Growth Hub](/dashboard/growth) | IEPOD: [IEPOD Hub](/dashboard/iepod) | TIMP: [TIMP Mentoring](/dashboard/timp) | Press: [IESA Press](/dashboard/press) | Teams: [Teams & EXCO](/dashboard/teams) | Apply: [Unit Applications](/dashboard/applications) | Freshers: [Freshers Hub](/dashboard/freshers) | Cohort: [Cohort Portal](/dashboard/cohort) | Profile: [Profile](/dashboard/profile) | Settings: [Settings](/dashboard/settings).
Authorized role portals: [Class Rep Portal](/dashboard/class-rep), [Team Head Portal](/dashboard/team-head), [IEPOD Manage](/dashboard/iepod/manage), and [TIMP Manage](/dashboard/timp/manage).
Public pages: [About](/about), [History](/history), [Public Events](/events), [Public IT Directory](/placements), [Blog](/blog), [Alumni Network](/alumni-network), [Contact](/contact)."""
    },
]


class VectorStoreEngine:
    """In-memory TF-IDF & Cosine Similarity Vector Retrieval Engine."""

    def __init__(self, corpus: List[Dict[str, Any]]):
        self.corpus = corpus
        self.doc_vectors: List[Dict[str, float]] = []
        self.idf: Dict[str, float] = {}
        self._build_vector_space()

    def _tokenize(self, text: str) -> List[str]:
        text = text.lower()
        words = re.findall(r"\b[a-z0-9]+\b", text)
        words = [w for w in words if w not in STOP_WORDS and len(w) > 1]
        bigrams = [f"{words[i]}_{words[i+1]}" for i in range(len(words) - 1)]
        return words + bigrams

    def _build_vector_space(self):
        num_docs = len(self.corpus)
        doc_freqs: Dict[str, int] = {}
        tf_list: List[Dict[str, float]] = []

        for doc in self.corpus:
            tokens = self._tokenize(f"{doc['title']} {doc['text']}")
            tf_dict: Dict[str, int] = {}
            for token in tokens:
                tf_dict[token] = tf_dict.get(token, 0) + 1
            scaled_tf = {token: (1.0 + math.log(count)) for token, count in tf_dict.items()}
            tf_list.append(scaled_tf)
            for token in scaled_tf.keys():
                doc_freqs[token] = doc_freqs.get(token, 0) + 1

        for term, df in doc_freqs.items():
            self.idf[term] = math.log((num_docs + 1.0) / (df + 0.5)) + 1.0

        for tf_dict in tf_list:
            vector: Dict[str, float] = {}
            squared_sum = 0.0
            for term, tf_val in tf_dict.items():
                val = tf_val * self.idf.get(term, 1.0)
                vector[term] = val
                squared_sum += val * val
            norm = math.sqrt(squared_sum) if squared_sum > 0 else 1.0
            self.doc_vectors.append({term: val / norm for term, val in vector.items()})

    def search(self, query: str, top_k: int = 3, threshold: float = 0.10) -> List[Dict[str, Any]]:
        query_tokens = self._tokenize(query)
        if not query_tokens:
            return []

        q_tf: Dict[str, int] = {}
        for token in query_tokens:
            q_tf[token] = q_tf.get(token, 0) + 1

        q_vector: Dict[str, float] = {}
        squared_sum = 0.0
        for token, count in q_tf.items():
            if token in self.idf:
                val = (1.0 + math.log(count)) * self.idf[token]
                q_vector[token] = val
                squared_sum += val * val

        norm = math.sqrt(squared_sum) if squared_sum > 0 else 1.0
        q_norm_vector = {token: val / norm for token, val in q_vector.items()}

        results = []
        for idx, doc_vector in enumerate(self.doc_vectors):
            score = sum(q_val * doc_vector[token] for token, q_val in q_norm_vector.items() if token in doc_vector)
            if score >= threshold:
                doc = self.corpus[idx].copy()
                doc["score"] = round(score, 4)
                results.append(doc)

        results.sort(key=lambda x: x["score"], reverse=True)
        return results[:top_k]


vector_store = VectorStoreEngine(CORPUS_DOCUMENTS)
