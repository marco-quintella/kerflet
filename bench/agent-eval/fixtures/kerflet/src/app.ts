import type { Db } from "./db.ts";

export async function listPostsWithAuthors(
	_db: Db,
): Promise<Array<{ title: string; authorName: string }>> {
	throw new Error("not implemented");
}

export async function deleteUser(_db: Db, _userId: number): Promise<void> {
	throw new Error("not implemented");
}

export async function recentPosts(_db: Db, _limit: number): Promise<Array<{ title: string }>> {
	throw new Error("not implemented");
}

export async function firstPostByAuthor(_db: Db, _authorId: number): Promise<{ title: string } | null> {
	throw new Error("not implemented");
}

export async function publishByAuthor(
	_db: Db,
	_authorId: number,
	_published: boolean,
): Promise<number> {
	throw new Error("not implemented");
}

export async function postsInRange(
	_db: Db,
	_from: Date,
	_to: Date,
): Promise<Array<{ title: string; createdAt: Date }>> {
	throw new Error("not implemented");
}

export async function tagsForPost(_db: Db, _postId: string): Promise<string[]> {
	throw new Error("not implemented");
}

export async function setSubtitle(
	_db: Db,
	_postId: string,
	_subtitle: string | null,
): Promise<void> {
	throw new Error("not implemented");
}

export async function postSummary(
	_db: Db,
	_postId: string,
): Promise<{ title: string; subtitle: string | null } | null> {
	throw new Error("not implemented");
}

export async function deleteOwnPost(_db: Db, _postId: string, _authorId: number): Promise<boolean> {
	throw new Error("not implemented");
}

export async function renameOwnPost(
	_db: Db,
	_postId: string,
	_authorId: number,
	_title: string,
): Promise<string | null> {
	throw new Error("not implemented");
}

export async function updatePostFields(
	_db: Db,
	_postId: string,
	_patch: { title?: string; published?: boolean },
): Promise<{ title: string; published: boolean } | null> {
	throw new Error("not implemented");
}
