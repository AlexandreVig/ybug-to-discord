export type YbugIdName = { id: string; name: string };

export type YbugCustomField = {
  id: string;
  name: string;
  value: string | number | boolean | YbugIdName | null;
};

export type YbugReport = {
  id: string;
  title: string;
  reportId: number;
  projectId: string;
  reporter: {
    name: string | null;
    email: string | null;
    phone: string | null;
  };
  url: string | null;
  comment: string | null;
  rating: number | null;
  ratingType: "stars" | "hearts" | "emoji" | null;
  netPromoterScore: number | null;
  priority: YbugIdName | null;
  type: YbugIdName | null;
  sourceType: string | null;
  createdAt: string;
  updatedAt: string;
  attributes: Record<string, string> | null;
  customUserData: string | null;
  reportUrl: string;
  screenshotUrl: string | null;
  videoUrl: string | null;
  customFields: YbugCustomField[] | null;
};

export type DiscordEmbedField = {
  name: string;
  value: string;
  inline?: boolean;
};

export type DiscordEmbed = {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string;
  footer?: { text: string; icon_url?: string };
  image?: { url: string };
  thumbnail?: { url: string };
  author?: { name: string; url?: string; icon_url?: string };
  fields?: DiscordEmbedField[];
};

export type DiscordWebhookBody = {
  username?: string;
  avatar_url?: string;
  content?: string;
  embeds?: DiscordEmbed[];
};
