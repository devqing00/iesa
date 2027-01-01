export interface HomeFaqItem {
  num: string;
  q: string;
  a: string;
  imgLeft: string;
  imgRight: string;
}

export const HOME_FAQS: HomeFaqItem[] = [
  {
    num: "01.",
    q: "WHO CAN JOIN THE IESA PLATFORM?",
    a: "Every undergraduate and postgraduate student in UI's Department of Industrial & Production Engineering can sign up and verify their account.",
    imgLeft: "/images/landing/robotics-hardware.jpg",
    imgRight: "/images/landing/engineering-lab.jpg",
  },
  {
    num: "02.",
    q: "WHAT DO I GET INSIDE THE STUDENT PORTAL?",
    a: "You get fast access to 100L–500L past questions, course notes, weekly class timetables, event QR tickets, dues receipts, and TIMP mentors.",
    imgLeft: "/images/landing/workshop-session.jpg",
    imgRight: "/images/landing/lecture-seminar.jpg",
  },
  {
    num: "03.",
    q: "WHAT IS IEPOD AND HOW DO I TAKE PART?",
    a: "IEPOD is our yearly Industrial Engineering Open Day. Students meet company leaders, tour showcases, and team up on real factory case challenges.",
    imgLeft: "/images/landing/innovation-team.jpg",
    imgRight: "/images/landing/community-gathering.jpg",
  },
  {
    num: "04.",
    q: "HOW DOES TIMP MENTORSHIP WORK?",
    a: "We pair 100L and junior students with experienced 200L–500L UI IPE student mentors for help with courses, study tips, and settling in.",
    imgLeft: "/images/landing/design-sprint.jpg",
    imgRight: "/images/landing/study-group.jpg",
  },
  {
    num: "05.",
    q: "HOW CAN I JOIN A COMMITTEE OR UNIT?",
    a: "Check our open academic, press, event, and media units on the Leadership page or apply straight from your student portal.",
    imgLeft: "/images/landing/students-discussion.jpg",
    imgRight: "/images/landing/lecture-seminar.jpg",
  },
];
