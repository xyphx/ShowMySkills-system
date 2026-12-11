import mongoose from 'mongoose';

const planFeatureSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: true,
      trim: true,
    },
    included: {
      type: Boolean,
      default: true,
    },
    placeholder: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const planSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['student', 'company'],
      required: true,
      index: true,
    },
    planKey: {
      type: String,
      enum: ['free', 'plus', 'pro'],
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    badge: {
      type: String,
      default: '',
      trim: true,
    },
    price: {
      type: String,
      default: '0',
      trim: true,
    },
    billingPeriod: {
      type: String,
      default: 'Forever',
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    features: {
      type: [planFeatureSchema],
      default: [],
    },
    isPopular: {
      type: Boolean,
      default: false,
    },
    buttonText: {
      type: String,
      default: '',
      trim: true,
    },
    sortOrder: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
  }
);

planSchema.index({ role: 1, planKey: 1 }, { unique: true });

export const DEFAULT_PLANS = {
  student: [
    {
      role: 'student',
      planKey: 'free',
      name: 'Free',
      badge: 'Starter',
      price: '0',
      billingPeriod: 'Forever',
      description: 'Everything you need to get started and showcase your skills.',
      isPopular: false,
      buttonText: 'Current plan',
      sortOrder: 1,
      features: [
        { text: 'Build your student skill profile', included: true, placeholder: false },
        { text: 'Browse & apply to internships', included: true, placeholder: false },
        { text: 'Connect with peers & mentors', included: true, placeholder: false },
        { text: 'Basic application tracking', included: true, placeholder: false },
        { text: 'Priority profile visibility [Placeholder]', included: false, placeholder: true },
        { text: 'Advanced career insights [Placeholder]', included: false, placeholder: true },
      ],
    },
    {
      role: 'student',
      planKey: 'plus',
      name: 'Plus',
      badge: 'Level up',
      price: '___',
      billingPeriod: '/ month',
      description: 'Enhanced tools to accelerate your internship and job applications.',
      isPopular: false,
      buttonText: 'Upgrade to Plus',
      sortOrder: 2,
      features: [
        { text: 'Everything in Free', included: true, placeholder: false },
        { text: 'Priority profile visibility [Placeholder]', included: true, placeholder: true },
        { text: 'Verified skill badges [Placeholder]', included: true, placeholder: true },
        { text: 'Application status tracking & alerts [Placeholder]', included: true, placeholder: true },
        { text: 'Direct mentor & recruiter insights [Placeholder]', included: false, placeholder: true },
      ],
    },
    {
      role: 'student',
      planKey: 'pro',
      name: 'Pro',
      badge: 'Most popular',
      price: '___',
      billingPeriod: '/ month',
      description: 'Extra tools and visibility to help you stand out.',
      isPopular: true,
      buttonText: 'Upgrade to Pro',
      sortOrder: 3,
      features: [
        { text: 'Everything in Free', included: true, placeholder: false },
        { text: 'Priority profile visibility [Placeholder]', included: true, placeholder: true },
        { text: 'Expanded portfolio showcase [Placeholder]', included: true, placeholder: true },
        { text: 'Direct mentor & recruiter insights [Placeholder]', included: true, placeholder: true },
      ],
    },
  ],
  company: [
    {
      role: 'company',
      planKey: 'free',
      name: 'Free',
      badge: 'Starter',
      price: '0',
      billingPeriod: 'Forever',
      description: 'Core hiring tools to discover talented students and post internships.',
      isPopular: false,
      buttonText: 'Current plan',
      sortOrder: 1,
      features: [
        { text: 'Post up to 2 active internships', included: true, placeholder: false },
        { text: 'Browse student talent directory', included: true, placeholder: false },
        { text: 'Basic applicant review and status updates', included: true, placeholder: false },
        { text: 'Direct student messaging', included: true, placeholder: false },
        { text: 'Unlimited internship postings [Placeholder]', included: false, placeholder: true },
        { text: 'Automated candidate skill matching [Placeholder]', included: false, placeholder: true },
      ],
    },
    {
      role: 'company',
      planKey: 'plus',
      name: 'Plus',
      badge: 'Level up',
      price: '___',
      billingPeriod: '/ month',
      description: 'Expanded recruitment tools for fast-growing hiring teams.',
      isPopular: false,
      buttonText: 'Upgrade to Plus',
      sortOrder: 2,
      features: [
        { text: 'Everything in Free', included: true, placeholder: false },
        { text: 'Post up to 10 active internships', included: true, placeholder: false },
        { text: 'Priority listing in student discovery feed', included: true, placeholder: false },
        { text: 'Team collaboration & multi-recruiter access [Placeholder]', included: true, placeholder: true },
        { text: 'Dedicated account manager & custom assessments [Placeholder]', included: false, placeholder: true },
      ],
    },
    {
      role: 'company',
      planKey: 'pro',
      name: 'Pro',
      badge: 'Most popular',
      price: '___',
      billingPeriod: '/ month',
      description: 'Full-scale enterprise talent acquisition and campus recruitment.',
      isPopular: true,
      buttonText: 'Upgrade to Pro',
      sortOrder: 3,
      features: [
        { text: 'Everything in Free & Plus', included: true, placeholder: false },
        { text: 'Unlimited active internship postings', included: true, placeholder: false },
        { text: 'Featured company badge & brand spotlight', included: true, placeholder: false },
        { text: 'Automated candidate skill matching & screening [Placeholder]', included: true, placeholder: true },
        { text: 'Dedicated talent advisor & campus drive support [Placeholder]', included: true, placeholder: true },
      ],
    },
  ],
};

planSchema.statics.getDefaultPlans = function (role) {
  if (role && DEFAULT_PLANS[role]) {
    return JSON.parse(JSON.stringify(DEFAULT_PLANS[role]));
  }
  return [
    ...JSON.parse(JSON.stringify(DEFAULT_PLANS.student)),
    ...JSON.parse(JSON.stringify(DEFAULT_PLANS.company)),
  ];
};

export const Plan = mongoose.models.Plan || mongoose.model('Plan', planSchema);
