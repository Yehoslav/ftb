/**
 * View shapes for content rows.
 *
 * These are what the routes render: post and page content already converted to
 * HTML, with the featured image flattened into a small object. They are view
 * shapes, not transport structures from another CMS.
 */

export interface MediaDetails {
    width: number;
    height: number;
}

export interface FeaturedImage {
    node: {
        sourceUrl: string;
        srcSet?: string | null;
        sizes?: string | null;
        mediaDetails?: MediaDetails | null;
    };
}

export interface PostView {
    title: string;
    slug: string;
    excerpt: string;
    content: string;
    date: string;
    category: string;
    tags: string[];
    /** Local DB row id (absent on preview posts). */
    dbId?: number;
    modified?: string | null;
    featuredImage?: FeaturedImage | null;
}

export interface PageView {
    title: string;
    slug: string;
    uri: string;
    content: string;
    date: string;
    modified?: string | null;
    featuredImage?: FeaturedImage | null;
}
