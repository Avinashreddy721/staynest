export type FirstOwnerResponse = {
	message: string;
	organization: {
		id: string;
		name: string;
		slug: string;
	};
	user: {
		id: string;
		email: string;
		fullName: string;
	};
};
