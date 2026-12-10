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
  "yc_batch": "W24",
  "yc_batch_original": "Winter 2024",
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
  "locations": [
    "San Francisco, CA, USA"
  ],
  "country": "United States",
  "regions": [
    "United States of America",
    "America / Canada"
  ],
  "is_hiring": true,
  "launched_at": "2024-03-21T01:46:57+00:00",
  "source": "yc",
  "source_url": "https://www.ycombinator.com/companies/raindrop",
  "updated_at": "2026-12-10T11:57:34.137228+00:00"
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
