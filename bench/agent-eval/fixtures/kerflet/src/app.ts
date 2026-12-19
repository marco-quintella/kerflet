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
