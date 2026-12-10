// Real API responses captured from the live database, shortened for display.
export const EXAMPLE_COMPANY = {
  "id": "e1e04fd4-409d-4da2-8945-8cbf9d0639bd",
  "slug": "raindrop",
  "name": "Raindrop",
  "website": "https://www.raindrop.ai",
  "one_liner": "Sentry for AI Agents",
  "long_description": "Monitor your AI agents the right way.\r\n\r\nAI engineers use Raindrop to get alerts about silent failures in their AI agents.\r\n\r\nRaindrop sends you alerts when your AI misbehaves and links straight to the events, so you can dig into the conversations or traces, understand the root cause, and fix it, fast.",
  "logo_url": "https://bookface-images.s3.amazonaws.com/small_logos/53f3136371147d755b0a7f4891db765c11734499.png",
  "investors": [
    "Y Combinator"
  ],
  "investor_sources": {
    "Y Combinator": "https://www.ycombinator.com/companies/raindrop"
  },
  "yc_batch": "W24",
  "yc_batch_original": "Winter 2024",
  "yc_url": "https://www.ycombinator.com/companies/raindrop",
  "top_company": false,
  "a16z_speedrun_cohort": null,
  "industries": [
    "B2B",
    "Engineering, Product and Design"
  ],
  "tags": [
    "B2B",
    "Monitoring",
    "AI"
  ],
  "status": "Active",
  "stage": "Growth",
  "team_size": 9,
  "year_founded": 2023,
  "locations": [
    "San Francisco, CA, USA"
  ],
  "country": "United States",
  "regions": [
    "United States of America",
    "America / Canada"
  ],
  "hq_state": null,
  "is_hiring": true,
  "open_jobs": 8,
  "launched_at": "2024-03-21T01:46:57+00:00",
  "founders": [
    {
      "name": "Zubin Koticha",
      "title": "Founder/CEO",
      "bio": "Building Raindrop – Sentry for AI products.\n\nPrev. cofounder & CEO of Opyn (acq. Coinbase), the first and largest DeFi options platform, with $15 + billion volume.\n\nUC Berkeley",
      "linkedin_url": "https://linkedin.com/in/zkoticha",
      "twitter_url": "https://twitter.com/snarkyzk"
    },
    {
      "name": "Alexis Gauba",
      "title": "Founder",
      "bio": "Building Raindrop: Sentry for AI agents. \n\nPreviously Co-Founder at Opyn (acquired by Coinbase), the first and largest DeFi options platform ($15b+ volume), inventing a new financial asset class known as the power perpetual (an option that has no expiry). Dropped out of UC Berkeley EECS",
      "linkedin_url": "https://linkedin.com/in/alexisgauba",
      "twitter_url": "https://twitter.com/AlexisGauba"
    },
    {
      "name": "Ben Hylak",
      "title": "Founder",
      "bio": "building raindrop (sentry for ai products)\n\nI was previously on the Human Interface team at Apple for 4 years, building out visionOS. \n\nbefore that, dabbled with robotics + avionics",
      "linkedin_url": "https://linkedin.com/in/benhylak",
      "twitter_url": "https://twitter.com/benhylak"
    }
  ],
  "primary_partner": "Diana Hu",
  "linkedin_url": "https://www.linkedin.com/company/raindrop-ai",
  "twitter_url": "https://x.com/raindrop_ai",
  "github_url": null,
  "crunchbase_url": null,
  "facebook_url": null,
  "women_founded": null,
  "black_founded": null,
  "hispanic_latino_founded": null,
  "nonprofit": false,
  "last_raise_date": null,
  "last_raise_amount": null,
  "raises": [],
  "industry_group": null,
  "sec_cik": null,
  "sources": [
    "yc"
  ],
  "source": "yc",
  "source_url": "https://www.ycombinator.com/companies/raindrop",
  "enriched_at": "2026-12-10T12:26:34.734734+00:00",
  "updated_at": "2026-12-10T12:28:08.063581+00:00"
} as const;

export const EXAMPLE_COMPANY_SHORT = {
  "slug": "raindrop",
  "name": "Raindrop",
  "website": "https://www.raindrop.ai",
  "one_liner": "Sentry for AI Agents",
  "investors": [
    "Y Combinator"
  ],
  "yc_batch": "W24",
  "industries": [
    "B2B",
    "Engineering, Product and Design"
  ],
  "status": "Active",
  "team_size": 9,
  "country": "United States",
  "is_hiring": true
} as const;

export const EXAMPLE_LIST_META = {"next_cursor": "bzoyNQ", "total": 91} as const;

export const EXAMPLE_FILTERS = {
  "investor": [
    {
      "value": "Y Combinator",
      "count": 6414
    }
  ],
  "batch": [
    {
      "value": "S27",
      "count": 1
    },
    {
      "value": "W27",
      "count": 28
    },
    {
      "value": "F26",
      "count": 239
    }
  ],
  "industry": [
    {
      "value": "B2B",
      "count": 3255
    },
    {
      "value": "Consumer",
      "count": 893
    },
    {
      "value": "Healthcare",
      "count": 716
    }
  ],
  "country": [
    {
      "value": "United States",
      "count": 4789
    },
    {
      "value": "United Kingdom",
      "count": 225
    },
    {
      "value": "India",
      "count": 218
    }
  ],
  "status": [
    {
      "value": "Active",
      "count": 4400
    },
    {
      "value": "Inactive",
      "count": 1125
    },
    {
      "value": "Acquired",
      "count": 867
    }
  ],
  "stage": [
    {
      "value": "Early",
      "count": 5306
    },
    {
      "value": "Growth",
      "count": 1108
    }
  ]
} as const;

export const EXAMPLE_STATS = {
  "total": 6414,
  "hiring": 1467,
  "by_investor": [
    {
      "value": "Y Combinator",
      "count": 6414
    }
  ],
  "by_batch": [
    {
      "value": "S27",
      "count": 1
    },
    {
      "value": "W27",
      "count": 28
    },
    {
      "value": "F26",
      "count": 239
    }
  ],
  "by_industry": [
    {
      "value": "B2B",
      "count": 3255
    },
    {
      "value": "Consumer",
      "count": 893
    },
    {
      "value": "Healthcare",
      "count": 716
    }
  ]
} as const;

// GET /v1/founders?q=collison&limit=2
export const EXAMPLE_FOUNDERS = {
  "data": [
    {
      "name": "Patrick Collison",
      "title": "Founder/CEO",
      "bio": null,
      "linkedin_url": "https://www.linkedin.com/in/patrickcollison/",
      "twitter_url": "https://twitter.com/patrickc",
      "company": {
        "slug": "stripe",
        "name": "Stripe",
        "one_liner": "Economic infrastructure for the internet.",
        "website": "http://stripe.com",
        "yc_batch": "S09",
        "yc_url": "https://www.ycombinator.com/companies/stripe",
        "industries": [
          "Fintech"
        ],
        "status": "Active"
      }
    },
    {
      "name": "John Collison",
      "title": "Founder/President",
      "bio": null,
      "linkedin_url": "https://www.linkedin.com/in/johnbcollison/",
      "twitter_url": "https://twitter.com/collision",
      "company": {
        "slug": "stripe",
        "name": "Stripe",
        "one_liner": "Economic infrastructure for the internet.",
        "website": "http://stripe.com",
        "yc_batch": "S09",
        "yc_url": "https://www.ycombinator.com/companies/stripe",
        "industries": [
          "Fintech"
        ],
        "status": "Active"
      }
    }
  ],
  "next_cursor": null,
  "total": 2
} as const;
